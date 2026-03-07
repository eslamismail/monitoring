import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs'
import { writeFile, readFile, mkdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import Device from '#models/device'
import Metric from '#models/metric'
import { MetricType } from '../enums/metric_type.js'
import { SimpleLinearRegression } from 'ml-regression'
import { mlConfig } from '../../config/ml.js'

/**
 * Helper to load XGBoost without noisy WASM fetch errors in Node.js.
 * Forces fallback to ArrayBuffer instantiation.
 */
async function getXGBoost() {
  const G = globalThis as any
  const oldInstantiate = G.WebAssembly?.instantiateStreaming
  if (oldInstantiate) {
    G.WebAssembly.instantiateStreaming = null
  }
  try {
    const { default: initXGBoost } = await import('ml-xgboost')
    return await initXGBoost
  } finally {
    if (oldInstantiate) {
      G.WebAssembly.instantiateStreaming = oldInstantiate
    }
  }
}

class DoubleExponentialSmoothing {
  private alpha: number
  private beta: number
  private level: number = 0
  private trend: number = 0
  private initialized: boolean = false

  // Increased alpha slightly so it reacts faster to sudden, sharp CPU spikes
  // Increased beta slightly so it learns the 'speed of increase' faster
  constructor(alpha = mlConfig.smoothing.alpha, beta = mlConfig.smoothing.beta) {
    this.alpha = Math.max(0, Math.min(1, alpha))
    this.beta = Math.max(0, Math.min(1, beta))
  }

  fit(data: number[]) {
    if (data.length === 0) return
    this.level = data[0]
    this.trend = data.length > 1 ? data[1] - data[0] : 0
    this.initialized = true

    for (let i = 1; i < data.length; i++) {
      this.update(data[i])
    }
  }

  update(value: number) {
    if (!this.initialized) {
      this.level = value
      this.initialized = true
      return
    }
    const lastLevel = this.level
    this.level = this.alpha * value + (1 - this.alpha) * (this.level + this.trend)
    this.trend = this.beta * (this.level - lastLevel) + (1 - this.beta) * this.trend
  }

  predict(stepsAhead: number): number {
    if (!this.initialized) return 0
    return this.level + stepsAhead * this.trend
  }
}

@inject()
export default class MlPredictionService {
  private async ensureModelsDir() {
    const modelsDir = app.makePath('storage', 'models')
    if (!fs.existsSync(modelsDir)) {
      await mkdir(modelsDir, { recursive: true })
    }
    return modelsDir
  }

  private async getModelPath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_model.json`)
  }

  private async getCapacityModelPath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_capacity_model.json`)
  }

  /**
   * Delete all model files for a device.
   */
  async deleteModels(deviceId: number) {
    const modelPath = await this.getModelPath(deviceId)
    const capModelPath = await this.getCapacityModelPath(deviceId)

    if (fs.existsSync(modelPath)) {
      await unlink(modelPath)
    }
    if (fs.existsSync(capModelPath)) {
      await unlink(capModelPath)
    }
  }

  private async getMetrics(deviceId: number) {
    const historyDays = mlConfig.data.historyDays
    const thirtyDaysAgo = new Date(Date.now() - historyDays * 24 * 60 * 60 * 1000)
    return await Metric.query()
      .where('device_id', deviceId)
      .where('collected_at', '>=', thirtyDaysAgo)
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
      ])
      .orderBy('collected_at', 'asc')
  }

  private processMetrics(rawMetrics: any[], specs: any) {
    const grouped: Record<
      string,
      {
        timestamp: number
        hour: number
        cpu?: number
        memory?: number
        disk?: number
        processes?: number
        maxCpuProc?: number
        maxMemProc?: number
      }
    > = {}

    for (const m of rawMetrics) {
      const millis = m.collectedAt.toMillis()
      const timeKey = Math.floor(millis / 60000).toString()
      if (!grouped[timeKey]) {
        grouped[timeKey] = {
          timestamp: millis,
          hour: new Date(millis).getHours(),
        }
      }

      const val = Number(m.value)
      if (m.metricType === MetricType.CPU) grouped[timeKey].cpu = val
      else if (m.metricType === MetricType.MEMORY) grouped[timeKey].memory = val
      else if (m.metricType === MetricType.DISK) {
        grouped[timeKey].disk = (grouped[timeKey].disk || 0) + val
      } else if (m.metricType === MetricType.PROCESS_STATS) {
        grouped[timeKey].processes = val
        grouped[timeKey].maxCpuProc = m.metadata?.max_cpu || 0
        grouped[timeKey].maxMemProc = m.metadata?.max_mem || 0
      }
    }

    const results: any[] = []
    let cpuBuffer: number[] = []

    // Convert object to array sorted by time
    const sortedVals = Object.values(grouped).sort((a, b) => a.timestamp - b.timestamp)

    // Incrementally update forecasting to save O(N^2) fit calls
    const cpuTS = new DoubleExponentialSmoothing()
    const memTS = new DoubleExponentialSmoothing()

    for (let i = 0; i < sortedVals.length; i++) {
      const g = sortedVals[i]
      const cpu = g.cpu || mlConfig.defaults.cpu
      const memory = g.memory || mlConfig.defaults.memory
      const disk = g.disk || mlConfig.defaults.disk
      const procs = g.processes || mlConfig.defaults.procs
      const maxCP = g.maxCpuProc || mlConfig.defaults.maxCpuProc
      const maxMP = g.maxMemProc || mlConfig.defaults.maxMemProc

      cpuTS.update(cpu)
      memTS.update(memory)

      // Time Series Forecasting Component (Predicting 2 hours ahead based on history up to `i`)
      let forecastCpu = cpu
      let forecastMem = memory
      if (i >= mlConfig.data.minHistoryForForecast) {
        forecastCpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))
        forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))
      }

      // Rolling Average Memory/State
      cpuBuffer.push(cpu)
      if (cpuBuffer.length > mlConfig.data.rollingAvgWindow) cpuBuffer.shift()
      const cpuRollingAvg = cpuBuffer.reduce((a: number, b: number) => a + b, 0) / cpuBuffer.length

      // Capacity Logic
      const freeCpu = Math.max(100 - cpu, 0)
      const cpuPerUser = Math.max(
        mlConfig.capacity.cpuPerUserMultiplier * (mlConfig.capacity.baseCpuCores / specs.cpuCores),
        mlConfig.capacity.minCpuPerUser
      )
      const capacity = Math.floor(freeCpu / cpuPerUser)

      // Realistic Target Logic (If forecast says CPU/MEM will crash, hours plummet)
      const baseDays = mlConfig.longevity.baseLifeDays
      const baseHours = baseDays * 24

      // We evaluate stress based on FORECASTED data (Proactive ML)
      let penaltyMultiplier = 1.0
      if (
        forecastCpu > mlConfig.longevity.criticalCpuThreshold ||
        forecastMem > mlConfig.longevity.criticalMemThreshold ||
        disk > mlConfig.longevity.criticalDiskThreshold
      ) {
        // Critical slope exponential penalty
        const excessCpu = Math.max(0, forecastCpu - mlConfig.longevity.criticalCpuThreshold)
        const excessMem = Math.max(0, forecastMem - mlConfig.longevity.criticalMemThreshold)
        penaltyMultiplier = Math.pow(mlConfig.longevity.penaltyBase, Math.max(excessCpu, excessMem))
      }

      // Heavy load subtracts life, but normal load leaves thousands of hours
      const stress =
        1 +
        forecastCpu * mlConfig.longevity.stressCpuWeight +
        forecastMem * mlConfig.longevity.stressMemWeight +
        procs * mlConfig.longevity.stressProcsWeight
      let hoursToFailure = baseHours / stress / penaltyMultiplier

      results.push({
        ...g,
        cpu,
        memory,
        disk,
        procs,
        maxCP,
        maxMP,
        cpuRollingAvg,
        forecastCpu,
        forecastMem,
        capacity,
        hoursToFailure: Math.max(hoursToFailure, 0),
      })
    }
    return results
  }

  async trainForDevice(deviceId: number) {
    const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()
    const specs = {
      cpuCores: Number(device.spec?.cpuCores) || 4,
      ramTotalGb: Number(device.spec?.ramTotalGb) || 8,
      storageTotalGb: Number(device.spec?.storageTotalGb) || 100,
    }

    const rawMetrics = await this.getMetrics(deviceId)
    const groupedData = this.processMetrics(rawMetrics, specs)

    // Synthetic History Backup - Generates a realistic pattern (Trend)
    if (groupedData.length < 10) {
      const now = Date.now()

      // We will create a trend that starts at 10% load and gradually climbs to ~95%
      // This teaches XGBoost that a *continuous* high trend is failure-inducing
      let syntheticCpu = 10
      let syntheticMem = 20

      for (let i = 0; i < 50; i++) {
        const ts = now - (50 - i) * 3600000 // Last 50 hours
        const hr = new Date(ts).getHours()

        // Add a slight climbing trend with minor random noise
        syntheticCpu = Math.min(99, syntheticCpu + Math.random() * 3)
        syntheticMem = Math.min(95, syntheticMem + Math.random() * 2)

        const c = syntheticCpu
        const m = syntheticMem
        const d = 50 + Math.random() * 20
        const p = 40 + c * 2 // Processes increase as CPU increases
        const mcp = Math.min(Math.random() * c, 95)
        const mmp = Math.random() * 500

        const baseLife = mlConfig.longevity.baseLifeDays * 24
        let mult = 1.0
        if (c > mlConfig.longevity.criticalCpuThreshold) {
          mult = Math.pow(
            mlConfig.longevity.penaltyBase,
            c - mlConfig.longevity.criticalCpuThreshold
          )
        }
        const stress = 1 + c * mlConfig.longevity.stressCpuWeight
        const h = Math.max(baseLife / stress / mult, 0)

        const freeCpu = Math.max(100 - c, 0)
        const cpuPerUser = Math.max(
          mlConfig.capacity.cpuPerUserMultiplier *
            (mlConfig.capacity.baseCpuCores / specs.cpuCores),
          mlConfig.capacity.minCpuPerUser
        )
        const cap = Math.floor(freeCpu / cpuPerUser)

        groupedData.push({
          timestamp: ts,
          hour: hr,
          cpu: c,
          memory: m,
          disk: d,
          procs: p,
          maxCP: mcp,
          maxMP: mmp,
          cpuRollingAvg: c,
          forecastCpu: c,
          forecastMem: m,
          capacity: Math.max(cap, 0),
          hoursToFailure: h,
        })
      }
    }

    // --- 1. Train Capacity Model with Normalized Timestamps ---
    const firstTs = groupedData[0]?.timestamp || 0
    const xCapacity = groupedData.map((d: any) => d.timestamp - firstTs)
    const yCapacity = groupedData.map((d: any) => d.capacity)
    const regression = new SimpleLinearRegression(xCapacity, yCapacity)

    const capModelPath = await this.getCapacityModelPath(deviceId)
    await writeFile(
      capModelPath,
      JSON.stringify({
        ...regression.toJSON(),
        firstTs,
      })
    )

    // --- 2. Train XGBoost Crash Predictor ---
    const xgboostLib = await getXGBoost()
    const XGBoostClass = xgboostLib.XGBoost || xgboostLib.default || xgboostLib

    // Feature set now uses proactive components like forecastCpu
    const inputs = groupedData.map((d: any) => [
      d.cpu,
      d.memory,
      d.disk,
      d.procs,
      d.maxCP,
      d.maxMP,
      d.forecastCpu, // Replacing cpuRollingAvg with Time Series Forecast
      d.hour, // Using DB timestamp hour
    ])
    const outputs = groupedData.map((d: any) => d.hoursToFailure)

    const failureModel = new XGBoostClass({
      booster: 'gbtree',
      objective: mlConfig.xgboost.objective,
      max_depth: mlConfig.xgboost.maxDepth,
      eta: mlConfig.xgboost.eta,
      min_child_weight: 1,
      subsample: mlConfig.xgboost.subsample,
      colsample_bytree: 1,
      silent: 1,
      iterations: mlConfig.xgboost.iterations,
    })

    failureModel.train(inputs, outputs)
    const modelPath = await this.getModelPath(deviceId)
    await writeFile(modelPath, JSON.stringify(failureModel.toJSON()))

    return { failureModel, regression }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) {
      await device.load('spec')
    }

    const xgboostLib = await getXGBoost()
    const XGBoostClass = xgboostLib.XGBoost || xgboostLib.default || xgboostLib

    let failureModel: any
    let regression: any

    let firstTs = 0
    try {
      const modelPath = await this.getModelPath(device.id)
      const capModelPath = await this.getCapacityModelPath(device.id)

      if (fs.existsSync(modelPath) && fs.existsSync(capModelPath)) {
        failureModel = XGBoostClass.load(JSON.parse(await readFile(modelPath, 'utf-8')))
        const capModelData = JSON.parse(await readFile(capModelPath, 'utf-8'))
        regression = SimpleLinearRegression.load(capModelData)
        firstTs = capModelData.firstTs || 0
      } else {
        const trained = await this.trainForDevice(device.id)
        failureModel = trained.failureModel
        regression = trained.regression
      }
    } catch (e) {
      const trained = await this.trainForDevice(device.id)
      failureModel = trained.failureModel
      regression = trained.regression
    }

    const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : mlConfig.defaults.cpu
    const memory = latestMetrics.memory?.value
      ? Number(latestMetrics.memory.value)
      : mlConfig.defaults.memory
    let disk = mlConfig.defaults.disk
    if (latestMetrics.disk) {
      disk = Object.values(latestMetrics.disk).reduce(
        (acc: number, curr: any) => acc + Number(curr.value || 0),
        0
      ) as number
    }

    const procStats = latestMetrics[MetricType.PROCESS_STATS] || {}
    const procCount = procStats.value ? Number(procStats.value) : mlConfig.defaults.procs
    const maxCpuProc = procStats.metadata?.max_cpu || mlConfig.defaults.maxCpuProc
    const maxMemProc = procStats.metadata?.max_mem || mlConfig.defaults.maxMemProc

    if (isNaN(cpu) || isNaN(memory) || isNaN(disk)) {
      return null
    }

    // Run Time Series on historic db to forecast 2h future for XGBoost input
    const history = await this.getMetrics(device.id)
    const cpuHist = history
      .filter((m) => m.metricType === MetricType.CPU)
      .map((m) => Number(m.value))

    let forecastCpu = cpu
    if (cpuHist.length > mlConfig.data.minHistoryForForecast) {
      const ts = new DoubleExponentialSmoothing()
      ts.fit(cpuHist)
      forecastCpu = Math.max(0, Math.min(100, ts.predict(mlConfig.smoothing.forecastSteps)))
    }

    const currentFeatures = [
      [
        cpu,
        memory,
        disk,
        procCount,
        maxCpuProc,
        maxMemProc,
        forecastCpu,
        new Date().getHours(), // For the live prediction, Date.now() is accurate
      ],
    ]

    const predictedHoursArr = failureModel.predict(currentFeatures)
    let predictedHours = predictedHoursArr[0]

    // Bounds checking for reality (3 years max, 1 hour min)
    predictedHours = Math.max(1, Math.min(predictedHours, mlConfig.longevity.baseLifeDays * 24))

    // Predict Capacity 24 hours into the future using Real Timestamp Base
    const tomorrowMillis = Date.now() + 24 * 3600000
    let predictedCapacity = Math.floor(regression.predict(tomorrowMillis - firstTs))

    // Bounds check to ensure Regression doesn't extrapolate infinite users
    // Maximum roughly 500 users for an average system to ensure safety
    const absoluteMaxUsers = mlConfig.capacity.absoluteMaxUsers
    predictedCapacity = Math.min(absoluteMaxUsers, Math.max(predictedCapacity, 0))

    const solutions = this.generateSolutions(latestMetrics, predictedHours, procStats)
    const predictedDate = new Date(Date.now() + predictedHours * 60 * 60 * 1000)

    const earliestMetric = history[0]
    let actualDays = mlConfig.data.historyDays
    if (earliestMetric) {
      const diffTime = Math.abs(Date.now() - earliestMetric.collectedAt.toMillis())
      const diffDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)))
      actualDays = diffDays
    }

    return {
      predicted_hours: Number(predictedHours.toFixed(2)),
      predicted_days: Number((predictedHours / 24).toFixed(2)),
      predicted_date: predictedDate.toISOString(),
      predicted_users: predictedCapacity as number,
      status: this.calculateStatus(predictedHours, latestMetrics),
      solutions: solutions.length > 0 ? solutions : undefined,
      based_on_data_days: actualDays,
    }
  }

  private calculateStatus(hours: number, metrics: any) {
    if (
      hours < mlConfig.status.criticalHours ||
      metrics.cpu?.value > mlConfig.status.criticalCpuValue
    )
      return 'critical'
    if (
      hours < mlConfig.status.warningHours ||
      metrics.cpu?.value > mlConfig.status.warningCpuValue
    )
      return 'warning' // 1 week
    return 'healthy'
  }

  private generateSolutions(latestMetrics: any, predictedHours: number, procStats: any) {
    const solutions: string[] = []
    const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : 10
    const memory = latestMetrics.memory?.value ? Number(latestMetrics.memory.value) : 20
    let disk = 50
    if (latestMetrics.disk) {
      disk = Object.values(latestMetrics.disk).reduce(
        (acc: number, curr: any) => acc + Number(curr.value || 0),
        0
      ) as number
    }
    const procCount = procStats.value ? Number(procStats.value) : 50
    const maxCpuProc = procStats.metadata?.max_cpu || 5

    if (cpu > mlConfig.solutions.cpuHigh) {
      if (maxCpuProc > mlConfig.solutions.maxCpuProcHigh) {
        solutions.push(
          `High CPU load detected. Process '${procStats.metadata?.top_cpu_name}' is consuming ${maxCpuProc}%. Consider terminating it.`
        )
      } else {
        solutions.push('Optimize resource-intensive processes or upgrade CPU cores.')
      }
    }
    if (memory > mlConfig.solutions.memHigh) {
      solutions.push('Identify memory leaks or increase physical RAM capacity.')
    }
    if (disk > mlConfig.solutions.diskHigh) {
      solutions.push('Clear temporary files, archive old logs, or expand storage.')
    }
    if (procCount > mlConfig.solutions.procCountHigh) {
      solutions.push('Exhaustive number of processes detected. Check for process fork bombs.')
    }

    if (solutions.length === 0 && predictedHours < mlConfig.status.warningHours) {
      solutions.push('AI Forecast detects an upward trend indicating potential hardware failure.')
      solutions.push('Consider baseline performance tuning or hardware health check.')
    }
    return solutions
  }
}

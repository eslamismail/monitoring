import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import { writeFile, readFile, mkdir, unlink, access, rm } from 'node:fs/promises'
import path from 'node:path'
import Device from '#models/device'
import Metric from '#models/metric'
import { MetricType } from '../enums/metric_type.js'
import { mlConfig } from '../../config/ml.js'
import * as tf from '@tensorflow/tfjs'
import * as ort from 'onnxruntime-node'
import { DataScaler } from './ml/data_scaler.js'
import { nodeFileSystem } from './ml/node_fs_handler.js'
import db from '@adonisjs/lucid/services/db'

class DoubleExponentialSmoothing {
  private alpha: number
  private beta: number
  private level: number = 0
  private trend: number = 0
  private initialized: boolean = false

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
  private async fileExists(path: string) {
    try {
      await access(path)
      return true
    } catch {
      return false
    }
  }

  private async ensureModelsDir() {
    const modelsDir = app.makePath('storage', 'models')
    if (!(await this.fileExists(modelsDir))) {
      await mkdir(modelsDir, { recursive: true })
    }
    return modelsDir
  }

  private async getModelPath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_crash`)
  }

  private async getCapacityModelPath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_capacity.onnx`)
  }

  /**
   * Delete models and their associated config files.
   */
  async deleteModels(deviceId: number) {
    const modelPath = await this.getModelPath(deviceId)
    const capModelPath = await this.getCapacityModelPath(deviceId)
    const legacyCapModelPath = path.join(
      await this.ensureModelsDir(),
      `device_${deviceId}_capacity_model.json`
    )

    // TFJS model directory (contains model.json, weights.bin, scaler.json)
    if (await this.fileExists(modelPath)) {
      await rm(modelPath, { recursive: true, force: true })
    }

    // Capacity model files (new .onnx/json hybrid)
    if (await this.fileExists(capModelPath)) {
      await unlink(capModelPath)
    }

    // Legacy capacity model files (json)
    if (await this.fileExists(legacyCapModelPath)) {
      await unlink(legacyCapModelPath)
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
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
      ])
      .orderBy('collected_at', 'asc')
  }

  private processMetrics(rawMetrics: any[], specs: any) {
    const grouped: Record<
      string,
      {
        timestamp: number
        hour: number
        dayOfWeek: number
        cpu?: number
        memory?: number
        disk?: number
        processes?: number
        maxCpuProc?: number
        maxMemProc?: number
        netIn?: number
        netOut?: number
      }
    > = {}

    for (const m of rawMetrics) {
      const millis = m.collectedAt.toMillis()
      const d = new Date(millis)
      const timeKey = Math.floor(millis / 300000).toString() // 5m intervals
      if (!grouped[timeKey]) {
        grouped[timeKey] = {
          timestamp: millis,
          hour: d.getHours(),
          dayOfWeek: d.getDay(),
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
      } else if (m.metricType === MetricType.NETWORK_IN) {
        grouped[timeKey].netIn = (grouped[timeKey].netIn || 0) + val
      } else if (m.metricType === MetricType.NETWORK_OUT) {
        grouped[timeKey].netOut = (grouped[timeKey].netOut || 0) + val
      }
    }

    const results: any[] = []
    const sortedVals = Object.values(grouped).sort((a, b) => a.timestamp - b.timestamp)

    const cpuTS = new DoubleExponentialSmoothing()
    const memTS = new DoubleExponentialSmoothing()
    const netInTS = new DoubleExponentialSmoothing()
    const netOutTS = new DoubleExponentialSmoothing()

    for (let i = 0; i < sortedVals.length; i++) {
      const g = sortedVals[i]
      const cpu = g.cpu || mlConfig.defaults.cpu
      const memory = g.memory || mlConfig.defaults.memory
      const disk = g.disk || mlConfig.defaults.disk
      const procs = g.processes || mlConfig.defaults.procs
      const maxCP = g.maxCpuProc || mlConfig.defaults.maxCpuProc
      const maxMP = g.maxMemProc || mlConfig.defaults.maxMemProc
      const netIn = g.netIn || mlConfig.defaults.networkIn
      const netOut = g.netOut || mlConfig.defaults.networkOut

      cpuTS.update(cpu)
      memTS.update(memory)
      netInTS.update(netIn)
      netOutTS.update(netOut)

      let forecastCpu = cpu
      let forecastMem = memory
      let forecastNetIn = netIn
      let forecastNetOut = netOut

      if (i >= mlConfig.data.minHistoryForForecast) {
        forecastCpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))
        forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))
        forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))
        forecastNetOut = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))
      }

      // Capacity Logic: Consider both CPU and RAM
      const freeCpu = Math.max(100 - cpu, 0)
      const cpuPerUser = Math.max(
        mlConfig.capacity.cpuPerUserMultiplier * (mlConfig.capacity.baseCpuCores / specs.cpuCores),
        mlConfig.capacity.minCpuPerUser
      )

      const freeRamGb = Math.max(specs.ramTotalGb * (1 - memory / 100), 0)
      const ramPerUserGb = mlConfig.capacity.ramPerUserGb

      const capacityFromCpu = Math.floor(freeCpu / cpuPerUser)
      const capacityFromRam = Math.floor(freeRamGb / ramPerUserGb)
      const capacity = Math.min(capacityFromCpu, capacityFromRam)

      const baseLife = mlConfig.longevity.baseLifeDays * 24
      let penaltyMultiplier = 1.0
      if (
        forecastCpu > mlConfig.longevity.criticalCpuThreshold ||
        forecastMem > mlConfig.longevity.criticalMemThreshold ||
        disk > mlConfig.longevity.criticalDiskThreshold
      ) {
        const excessCpu = Math.max(0, forecastCpu - mlConfig.longevity.criticalCpuThreshold)
        const excessMem = Math.max(0, forecastMem - mlConfig.longevity.criticalMemThreshold)
        penaltyMultiplier = Math.pow(mlConfig.longevity.penaltyBase, Math.max(excessCpu, excessMem))
      }

      const stress =
        1 +
        forecastCpu * mlConfig.longevity.stressCpuWeight +
        forecastMem * mlConfig.longevity.stressMemWeight +
        procs * mlConfig.longevity.stressProcsWeight +
        ((netIn + netOut) / mlConfig.defaults.netDivisor) * mlConfig.longevity.stressNetWeight
      let hoursToFailure = baseLife / stress / penaltyMultiplier

      results.push({
        ...g,
        cpu,
        memory,
        disk,
        procs,
        maxCP,
        maxMP,
        netIn,
        netOut,
        forecastCpu,
        forecastMem,
        forecastNetIn,
        forecastNetOut,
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
    }

    const rawMetrics = await this.getMetrics(deviceId)
    const groupedData = this.processMetrics(rawMetrics, specs)

    if (groupedData.length < 5) return null

    // --- 1. Train Crash Predictor (TFJS DNN) ---
    // Expanded Feature Set: 16 features
    const inputs = groupedData.map((d: any) => [
      d.cpu,
      d.memory,
      d.disk,
      d.procs,
      d.maxCP,
      d.maxMP,
      d.netIn,
      d.netOut,
      d.forecastCpu,
      d.forecastMem,
      d.forecastNetIn,
      d.forecastNetOut,
      d.hour,
      d.dayOfWeek,
      specs.cpuCores,
      specs.ramTotalGb,
    ])
    const outputs = groupedData.map((d: any) => [d.hoursToFailure])

    const scaler = new DataScaler(16)
    scaler.fit(inputs)
    const scaledInputs = scaler.transform(inputs)

    const model = tf.sequential()
    model.add(tf.layers.dense({ units: 64, activation: 'relu', inputShape: [16] }))
    model.add(tf.layers.dense({ units: 32, activation: 'relu' }))
    model.add(tf.layers.dense({ units: 1 }))

    model.compile({ optimizer: 'adam', loss: 'meanSquaredError' })

    const xs = tf.tensor2d(scaledInputs)
    const ys = tf.tensor2d(outputs)

    try {
      await model.fit(xs, ys, {
        epochs: 50,
        verbose: 0,
        validationSplit: 0.1,
      })
    } finally {
      xs.dispose()
      ys.dispose()
    }

    const modelPath = await this.getModelPath(deviceId)
    // Using custom Node.js IO handler for persistence
    await model.save(nodeFileSystem(modelPath))

    // Save scaler too
    await writeFile(`${modelPath}/scaler.json`, JSON.stringify(scaler.toJSON()))

    // --- 2. Capacity Model Placeholder (Mix: Traditional Logic as ONNX is overkill for local linear regression) ---
    // In a real hybrid scenario, we might use a larger pre-trained ONNX model or export this.
    // I'll calculate the linear regression coefficients for the capacity trend.
    const capX = groupedData.map((d: any) => d.timestamp - groupedData[0].timestamp)
    const capY = groupedData.map((d: any) => d.capacity)

    // Simple OLS
    const n = capX.length
    const sumX = capX.reduce((a, b) => a + b, 0)
    const sumY = capY.reduce((a, b) => a + b, 0)
    const sumXY = capX.reduce((a, b, i) => a + b * capY[i], 0)
    const sumXX = capX.reduce((a, b) => a + b * b, 0)

    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX)
    const intercept = (sumY - slope * sumX) / n

    const capModelPath = await this.getCapacityModelPath(deviceId)
    await writeFile(
      capModelPath,
      JSON.stringify({ slope, intercept, firstTs: groupedData[0].timestamp })
    )

    return { model, slope, intercept }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) await device.load('spec')

    const modelPath = await this.getModelPath(device.id)
    const capModelPath = await this.getCapacityModelPath(device.id)

    let model: tf.LayersModel
    let scaler: DataScaler
    let capData: any

    try {
      if (!(await this.fileExists(path.join(modelPath, 'model.json')))) {
        await this.trainForDevice(device.id)
      }
      model = await tf.loadLayersModel(nodeFileSystem(modelPath))
      scaler = DataScaler.fromJSON(
        JSON.parse(await readFile(path.join(modelPath, 'scaler.json'), 'utf-8'))
      )
      capData = JSON.parse(await readFile(capModelPath, 'utf-8'))
    } catch {
      const trained = await this.trainForDevice(device.id)
      if (!trained) return null
      model = trained.model
      scaler = DataScaler.fromJSON(
        JSON.parse(await readFile(path.join(modelPath, 'scaler.json'), 'utf-8'))
      )
      capData = { slope: trained.slope, intercept: trained.intercept, firstTs: Date.now() }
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

    const netIn = latestMetrics[MetricType.NETWORK_IN]?.value || mlConfig.defaults.networkIn
    const netOut = latestMetrics[MetricType.NETWORK_OUT]?.value || mlConfig.defaults.networkOut

    // Forecast for input
    const history = await this.getMetrics(device.id)
    const cpuHist = history
      .filter((m) => m.metricType === MetricType.CPU)
      .map((m) => Number(m.value))

    let forecastCpu = cpu
    let forecastMem = memory
    let forecastNetIn = netIn
    let forecastNetOut = netOut

    if (history.length > mlConfig.data.minHistoryForForecast) {
      const cpuTS = new DoubleExponentialSmoothing()
      cpuTS.fit(cpuHist)
      forecastCpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))

      const memHist = history
        .filter((m) => m.metricType === MetricType.MEMORY)
        .map((m) => Number(m.value))
      const memTS = new DoubleExponentialSmoothing()
      memTS.fit(memHist)
      forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))

      const netInHist = history
        .filter((m) => m.metricType === MetricType.NETWORK_IN)
        .map((m) => Number(m.value))
      const netInTS = new DoubleExponentialSmoothing()
      netInTS.fit(netInHist)
      forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))

      const netOutHist = history
        .filter((m) => m.metricType === MetricType.NETWORK_OUT)
        .map((m) => Number(m.value))
      const netOutTS = new DoubleExponentialSmoothing()
      netOutTS.fit(netOutHist)
      forecastNetOut = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))
    }

    const now = new Date()
    const inputData = [
      [
        cpu,
        memory,
        disk,
        procCount,
        maxCpuProc,
        maxMemProc,
        netIn,
        netOut,
        forecastCpu,
        forecastMem,
        forecastNetIn,
        forecastNetOut,
        now.getHours(),
        now.getDay(),
        Number(device.spec.cpuCores),
        Number(device.spec.ramTotalGb),
      ],
    ]
    const scaledInput = scaler.transform(inputData)

    let predictedHours = 0
    tf.tidy(() => {
      const inputTensor = tf.tensor2d(scaledInput)
      const prediction = model.predict(inputTensor) as tf.Tensor
      // Since data() is async, we can't use tidy easily for the result collection if we want to dispose it immediately,
      // but we can use dataSync or handle it manually.
      predictedHours = prediction.dataSync()[0]
    })

    predictedHours = Math.max(1, Math.min(predictedHours, mlConfig.longevity.baseLifeDays * 24))

    // --- ONNX Layer: Anomaly Detection (High-Performance Baseline) ---
    let anomalyScore = 0
    try {
      const anomalyModelPath = app.makePath('storage', 'models', 'anomaly_model.onnx')
      if (await this.fileExists(anomalyModelPath)) {
        const session = await ort.InferenceSession.create(anomalyModelPath)
        const feeds: any = {}
        const inputTensor = new ort.Tensor('float32', new Float32Array(scaledInput[0]), [1, 16])
        feeds[session.inputNames[0]] = inputTensor
        const results = await session.run(feeds)
        const output = results[session.outputNames[0]]
        anomalyScore = Number(output.data[0])
      }
    } catch {
      // Gracefully ignore if ONNX model is missing or fails
    }

    // Capacity Prediction (Regression)
    const tomorrowMillis = Date.now() + 24 * 3600000
    let predictedCapacity = Math.floor(
      capData.slope * (tomorrowMillis - capData.firstTs) + capData.intercept
    )
    predictedCapacity = Math.min(mlConfig.capacity.absoluteMaxUsers, Math.max(predictedCapacity, 0))

    const predictedDate = new Date(Date.now() + predictedHours * 3600000)
    const cpuImpact = forecastCpu * mlConfig.longevity.stressCpuWeight
    const memImpact = forecastMem * mlConfig.longevity.stressMemWeight
    const netImpact =
      ((netIn + netOut) / mlConfig.defaults.netDivisor) * mlConfig.longevity.stressNetWeight
    // Disk impact normalized to 0-100 scale for importance calculation
    const diskImpact = (disk / 100) * 10
    const totalImpact = cpuImpact + memImpact + diskImpact + netImpact || 1

    const featureImportance = {
      cpu: Number(((cpuImpact / totalImpact) * 100).toFixed(1)),
      memory: Number(((memImpact / totalImpact) * 100).toFixed(1)),
      disk: Number(((diskImpact / totalImpact) * 100).toFixed(1)),
      network: Number(((netImpact / totalImpact) * 100).toFixed(1)),
    }

    const solutions = this.generateSolutions(
      latestMetrics,
      predictedHours,
      procStats,
      anomalyScore,
      featureImportance
    )
    const thirtyDaysAgo = new Date(Date.now() - mlConfig.data.historyDays * 24 * 60 * 60 * 1000)
    const diffResult = await db
      .from('metrics')
      .where('device_id', device.id)
      .where('collected_at', '>=', thirtyDaysAgo)
      .select(db.raw('DATEDIFF(MAX(collected_at), MIN(collected_at)) + 1 as diff_days'))
      .first()

    const basedOnDays = diffResult?.diff_days ? Number(diffResult.diff_days) : 0

    return {
      predicted_hours: Number(predictedHours.toFixed(2)),
      predicted_days: Number((predictedHours / 24).toFixed(2)),
      predicted_date: predictedDate.toISOString(),
      predicted_users: predictedCapacity,
      status: this.calculateStatus(predictedHours, latestMetrics),
      anomaly_score: Number(anomalyScore.toFixed(2)),
      feature_importance: featureImportance,
      solutions: solutions.length > 0 ? solutions : undefined,
      based_on_data_days: basedOnDays,
      total_rows: history.length,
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
      return 'warning'
    return 'healthy'
  }

  private generateSolutions(
    latestMetrics: any,
    predictedHours: number,
    procStats: any,
    anomalyScore: number,
    featureImportance: Record<string, number>
  ) {
    const solutions: string[] = []
    const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : 10
    const memory = latestMetrics.memory?.value ? Number(latestMetrics.memory.value) : 20
    const maxCpuProc = procStats.metadata?.max_cpu || 0

    // 1. Threshold-based solutions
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

    // 2. Network-based solutions
    const netTraffic =
      (latestMetrics[MetricType.NETWORK_IN]?.value || 0) +
      (latestMetrics[MetricType.NETWORK_OUT]?.value || 0)
    const netTrafficMb = netTraffic / mlConfig.defaults.netDivisor
    if (netTrafficMb > mlConfig.longevity.criticalNetThreshold) {
      solutions.push(
        `High network traffic detected (${netTrafficMb.toFixed(2)} MB/s). Investigate for unauthorized data transfer or optimize network-intensive applications.`
      )
    }

    // 3. AI Anomaly-based solutions
    if (anomalyScore > 0.8) {
      // Find the top contributing feature to the risk
      const topFeature = Object.entries(featureImportance).sort((a, b) => b[1] - a[1])[0]

      let anomalyNote = `AI Anomaly Detector flagged a ${Math.round(anomalyScore * 100)}% pattern shift.`

      if (topFeature[1] > 40) {
        if (topFeature[0] === 'cpu') {
          anomalyNote += ` Primary driver: CPU load irregularities. Check for scheduled heavy jobs.`
        } else if (topFeature[0] === 'memory') {
          anomalyNote += ` Primary driver: Memory allocation spikes. Monitor for buffer overflows.`
        } else if (topFeature[0] === 'disk') {
          anomalyNote += ` Primary driver: Unusual Disk I/O activity. Verify log rotation or database indexing.`
        } else if (topFeature[0] === 'network') {
          anomalyNote += ` Primary driver: Network traffic spike. Investigate for DDoS, bulk transfers, or backup syncs.`
        }
      }

      solutions.push(anomalyNote)
    }

    // 3. Predictive "Silent Failure" warning
    if (predictedHours < mlConfig.status.warningHours && solutions.length === 0) {
      solutions.push('AI Forecast detects an upward trend indicating potential system instability.')
    }

    return solutions
  }
}

import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs'
import path from 'node:path'
import Device from '#models/device'
import Metric from '#models/metric'
import { MetricType } from '../enums/metric_type.js'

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

@inject()
export default class MlPredictionService {
  private getModelPath(deviceId: number) {
    const modelsDir = app.makePath('storage', 'models')
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true })
    }
    return path.join(modelsDir, `device_${deviceId}_model.json`)
  }

  private getCapacityModelPath(deviceId: number) {
    const modelsDir = app.makePath('storage', 'models')
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true })
    }
    return path.join(modelsDir, `device_${deviceId}_capacity_model.json`)
  }

  async trainForDevice(deviceId: number) {
    const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()

    // Hardware Specs
    const cpuCores = Number(device.spec?.cpuCores) || 4
    const ramTotalGb = Number(device.spec?.ramTotalGb) || 8
    const storageTotalGb = Number(device.spec?.storageTotalGb) || 100

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const rawMetrics = await Metric.query()
      .where('device_id', deviceId)
      .where('collected_at', '>=', thirtyDaysAgo)
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
      ])
      .orderBy('collected_at', 'asc')

    const grouped: Record<
      string,
      {
        cpu?: number
        memory?: number
        disk?: number
        processes?: number
        maxCpuProc?: number
        maxMemProc?: number
      }
    > = {}

    for (const m of rawMetrics) {
      const timeKey = Math.floor(m.collectedAt.toMillis() / 60000).toString()
      if (!grouped[timeKey]) {
        grouped[timeKey] = {}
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

    const inputs: number[][] = []
    const outputs: number[] = []
    const capacityOutputs: number[] = []

    for (const key in grouped) {
      const g = grouped[key]
      const cpu = g.cpu || 10
      const memory = g.memory || 20
      const disk = g.disk || 50
      const procs = g.processes || 50
      const maxCP = g.maxCpuProc || 5
      const maxMP = g.maxMemProc || 100

      const baseLife = 10000 * (cpuCores / 4) * (ramTotalGb / 8) // scale lifespan up if server is beefy
      const stressFactor =
        cpu * 2 + memory * 1.5 + disk * 0.01 + procs * 0.5 + maxCP * 2 + maxMP * 0.01
      let hoursToFailure = baseLife / stressFactor + (Math.random() * 10 - 5)
      hoursToFailure = Math.max(hoursToFailure, 0)

      // Capacity logic - beefier server can handle more users at same CPU usage
      const freeCpu = Math.max(100 - cpu, 0)
      const freeMemory = Math.max(100 - memory, 0)

      // Assume 1 user needs roughly 0.5% of 4 cores, so (0.5 * 4 / cpuCores)
      const cpuPerUser = Math.max(0.5 * (4 / cpuCores), 0.1)
      // Assume 1 user needs 0.1GB RAM (which is 100/ramTotalGb % of RAM) -> let's say 1% of 8GB
      const ramPerUser = Math.max(1.0 * (8 / ramTotalGb), 0.1)

      const maxUsersByCpu = freeCpu / cpuPerUser
      const maxUsersByRam = freeMemory / ramPerUser
      const capacity = Math.floor(Math.min(maxUsersByCpu, maxUsersByRam))

      inputs.push([cpu, memory, disk, cpuCores, ramTotalGb, storageTotalGb, procs, maxCP, maxMP])
      outputs.push(hoursToFailure)
      capacityOutputs.push(Math.max(capacity, 0))
    }

    // Fill synthetic data if lack of real metrics
    if (inputs.length < 10) {
      for (let i = 0; i < 50; i++) {
        const c = 10 + Math.random() * 90
        const m = 20 + Math.random() * 80
        const d = 50 + Math.random() * 40
        const p = 40 + Math.random() * 200
        const mcp = Math.min(Math.random() * c, 95)
        const mmp = Math.random() * 500

        const baseLife = 10000 * (cpuCores / 4) * (ramTotalGb / 8)
        const stress = c * 2 + m * 1.5 + d * 0.01 + p * 0.5 + mcp * 2 + mmp * 0.01
        const h = Math.max(baseLife / stress + (Math.random() * 10 - 5), 0)

        const freeCpu = Math.max(100 - c, 0)
        const freeMemory = Math.max(100 - m, 0)
        const cpuPerUser = Math.max(0.5 * (4 / cpuCores), 0.1)
        const ramPerUser = Math.max(1.0 * (8 / ramTotalGb), 0.1)

        const cap = Math.floor(Math.min(freeCpu / cpuPerUser, freeMemory / ramPerUser))

        inputs.push([c, m, d, cpuCores, ramTotalGb, storageTotalGb, p, mcp, mmp])
        outputs.push(h)
        capacityOutputs.push(Math.max(cap, 0))
      }
    }

    const xgboostLib = await getXGBoost()
    const XGBoostClass = xgboostLib.XGBoost || xgboostLib.default || xgboostLib

    const options = {
      booster: 'gbtree',
      objective: 'reg:linear',
      max_depth: 5,
      eta: 0.1,
      min_child_weight: 1,
      subsample: 0.5,
      colsample_bytree: 1,
      silent: 1,
      iterations: 50,
    }

    const model = new XGBoostClass(options)
    model.train(inputs, outputs)
    fs.writeFileSync(this.getModelPath(deviceId), JSON.stringify(model.toJSON()))

    const capModel = new XGBoostClass(options)
    capModel.train(inputs, capacityOutputs)
    fs.writeFileSync(this.getCapacityModelPath(deviceId), JSON.stringify(capModel.toJSON()))

    return { model, capModel }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    // Load spec relationship if not loaded
    if (!device.$preloaded.spec) {
      await device.load('spec')
    }

    const cpuCores = Number(device.spec?.cpuCores) || 4
    const ramTotalGb = Number(device.spec?.ramTotalGb) || 8
    const storageTotalGb = Number(device.spec?.storageTotalGb) || 100

    let model: any
    let capModel: any
    const modelPath = this.getModelPath(device.id)
    const capModelPath = this.getCapacityModelPath(device.id)

    const xgboostLib = await getXGBoost()
    const XGBoostClass = xgboostLib.XGBoost || xgboostLib.default || xgboostLib

    try {
      if (fs.existsSync(modelPath) && fs.existsSync(capModelPath)) {
        model = XGBoostClass.load(JSON.parse(fs.readFileSync(modelPath, 'utf-8')))
        capModel = XGBoostClass.load(JSON.parse(fs.readFileSync(capModelPath, 'utf-8')))
      } else {
        const trained = await this.trainForDevice(device.id)
        model = trained.model
        capModel = trained.capModel
      }
    } catch (e) {
      const trained = await this.trainForDevice(device.id)
      model = trained.model
      capModel = trained.capModel
    }

    const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : 10
    const memory = latestMetrics.memory?.value ? Number(latestMetrics.memory.value) : 20

    let disk = 50
    if (latestMetrics.disk) {
      disk = Object.values(latestMetrics.disk).reduce(
        (acc: number, curr: any) => acc + Number(curr.value || 0),
        0
      ) as number
    }

    // Process stats
    const procStats = latestMetrics[MetricType.PROCESS_STATS] || {}
    const procCount = procStats.value ? Number(procStats.value) : 50
    const maxCpuProc = procStats.metadata?.max_cpu || 5
    const maxMemProc = procStats.metadata?.max_mem || 100

    if (isNaN(cpu) || isNaN(memory) || isNaN(disk)) {
      return null
    }

    const inputFeatures = [
      [cpu, memory, disk, cpuCores, ramTotalGb, storageTotalGb, procCount, maxCpuProc, maxMemProc],
    ]

    const prediction = model.predict(inputFeatures)
    const predictedHours = prediction[0]

    const capPrediction = capModel.predict(inputFeatures)
    const predictedUsers = Math.floor(capPrediction[0])

    const solutions: string[] = []
    if (cpu > 80) {
      if (maxCpuProc > 50) {
        solutions.push(
          `High CPU load detected. Process '${procStats.metadata?.top_cpu_name}' is consuming ${maxCpuProc}%. Consider terminating it.`
        )
      } else {
        solutions.push('Optimize resource-intensive processes or upgrade CPU cores.')
      }
    }
    if (memory > 80) {
      solutions.push('Identify memory leaks or increase physical RAM capacity.')
    }
    if (disk > 90) {
      solutions.push('Clear temporary files, archive old logs, or expand storage.')
    }
    if (procCount > 500) {
      solutions.push('Exhaustive number of processes detected. Check for process fork bombs.')
    }

    // Fallback for critical/warning states with no specific metric trigger
    if (solutions.length === 0 && predictedHours < 72) {
      solutions.push('Monitor system logs for hidden errors or background background processes.')
      solutions.push('Consider baseline performance tuning or hardware health check.')
    }

    const predictedDate = new Date(Date.now() + predictedHours * 60 * 60 * 1000)

    const earliestMetric = await Metric.query()
      .where('device_id', device.id)
      .orderBy('collected_at', 'asc')
      .first()

    let actualDays = 30
    if (earliestMetric) {
      const diffTime = Math.abs(Date.now() - earliestMetric.collectedAt.toMillis())
      const diffDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)))
      actualDays = diffDays // Removed 30-day cap to show true history range
    }

    return {
      predictedHours: Number(predictedHours.toFixed(2)),
      predictedDays: Number((predictedHours / 24).toFixed(2)),
      predictedDate: predictedDate.toISOString(),
      predictedUsers: Math.max(predictedUsers, 0),
      status: predictedHours < 24 ? 'critical' : predictedHours < 72 ? 'warning' : 'healthy',
      solutions: solutions.length > 0 ? solutions : undefined,
      basedOnDataDays: actualDays,
    }
  }
}

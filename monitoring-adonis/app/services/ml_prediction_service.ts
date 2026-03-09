import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import { writeFile, readFile, mkdir, unlink, access, rm } from 'node:fs/promises'
import logger from '@adonisjs/core/services/logger'
import path from 'node:path'
import Device from '#models/device'
import { MetricType } from '../enums/metric_type.js'
import { mlConfig } from '../../config/ml.js'
import * as tf from '@tensorflow/tfjs'
import * as ort from 'onnxruntime-node'
import { DataScaler } from './ml/data_scaler.js'
import { nodeFileSystem } from './ml/node_fs_handler.js'
import { DoubleExponentialSmoothing } from './ml/double_exponential_smoothing.js'
import db from '@adonisjs/lucid/services/db'
import HeavyLoggingService from '#services/heavy_logging_service'

interface MlSpecs {
  cpuCores: number
  ramTotalGb: number
}

const WINDOW_SIZE = 10
const FEATURE_COUNT = 23

interface MetricHistory {
  collectedAt: DateTime
  metricType: MetricType
  value: number
  metadata: {
    max_cpu?: number
    max_mem?: number
  }
}

@inject()
export default class MlPredictionService {
  private static anomalySession: ort.InferenceSession | null = null
  private static modelCache: Map<string, tf.LayersModel> = new Map()
  private static scalerCache: Map<string, DataScaler> = new Map()
  private static readonly MAX_CACHED_DEVICES = 20

  constructor(private heavyLogging: HeavyLoggingService) {}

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

  private async getAutoencoderPath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_autoencoder`)
  }

  private async getProfilePath(deviceId: number) {
    const modelsDir = await this.ensureModelsDir()
    return path.join(modelsDir, `device_${deviceId}_profile.json`)
  }

  private async getProfile(deviceId: number): Promise<Record<number, number>> {
    const profilePath = await this.getProfilePath(deviceId)
    if (!(await this.fileExists(profilePath))) return {}
    try {
      return JSON.parse(await readFile(profilePath, 'utf-8'))
    } catch {
      return {}
    }
  }

  private async updateProfile(deviceId: number, hour: number, error: number) {
    const profile = await this.getProfile(deviceId)
    const currentAvg = profile[hour] ?? error
    // Slow EMA update for the baseline profile
    profile[hour] = currentAvg * 0.99 + error * 0.01
    await writeFile(await this.getProfilePath(deviceId), JSON.stringify(profile))
  }

  /**
   * Delete models and their associated config files.
   */
  async deleteModels(deviceId: number) {
    const modelPath = await this.getModelPath(deviceId)
    const capModelPath = await this.getCapacityModelPath(deviceId)
    const aeModelPath = await this.getAutoencoderPath(deviceId)

    // Clear in-memory cache
    MlPredictionService.modelCache.delete(`${deviceId}_crash`)
    MlPredictionService.modelCache.delete(`${deviceId}_ae`)
    MlPredictionService.scalerCache.delete(deviceId.toString())

    const legacyCapModelPath = path.join(
      await this.ensureModelsDir(),
      `device_${deviceId}_capacity_model.json`
    )

    // TFJS model directory (contains model.json, weights.bin, scaler.json)
    if (await this.fileExists(modelPath)) {
      await rm(modelPath, { recursive: true, force: true })
    }

    // Autoencoder directory
    if (await this.fileExists(aeModelPath)) {
      await rm(aeModelPath, { recursive: true, force: true })
    }

    // Capacity model files (new .onnx/json hybrid)
    if (await this.fileExists(capModelPath)) {
      await unlink(capModelPath)
    }

    // Legacy capacity model files (json)
    if (await this.fileExists(legacyCapModelPath)) {
      await unlink(legacyCapModelPath)
    }

    // Profile file
    const profilePath = await this.getProfilePath(deviceId)
    if (await this.fileExists(profilePath)) {
      await unlink(profilePath)
    }
  }

  private async getMetrics(deviceId: number): Promise<MetricHistory[]> {
    const historyDays = mlConfig.data.historyDays
    const thirtyDaysAgo = DateTime.now().minus({ days: historyDays }).toSQL()

    // Using raw SQL for Aggregated Buckets (Downsampling in DB)
    // This is significantly faster for large datasets as it reduces the rows sent to Node.js
    const result = await db.rawQuery(
      `
      SELECT 
        FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(collected_at) / 300) * 300) AS bucket_ts,
        metric_type as metricType,
        AVG(CAST(value AS DECIMAL(10,2))) as value,
        JSON_OBJECT(
          'max_cpu', MAX(CAST(JSON_EXTRACT(metadata, '$.max_cpu') AS DECIMAL(10,2))),
          'max_mem', MAX(CAST(JSON_EXTRACT(metadata, '$.max_mem') AS DECIMAL(10,2)))
        ) as metadata
      FROM metrics
      WHERE device_id = ? 
        AND collected_at >= ?
        AND metric_type IN (?, ?, ?, ?, ?, ?)
      GROUP BY bucket_ts, metricType
      ORDER BY bucket_ts ASC
    `,
      [
        deviceId,
        thirtyDaysAgo,
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
      ]
    )

    // Convert back to format expected by processMetrics
    return result[0].map((row: any) => ({
      collectedAt: DateTime.fromJSDate(new Date(row.bucket_ts)),
      metricType: row.metricType,
      value: row.value,
      metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata,
    }))
  }

  private createSequences(data: any[], windowSize: number, specs: MlSpecs) {
    const sequences = []
    const targets = []
    for (let i = 0; i <= data.length - windowSize; i++) {
      const window = data.slice(i, i + windowSize)
      sequences.push(
        window.map((d: any) => [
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
          d.cpuLag1,
          d.cpuLag2,
          d.memLag1,
          d.memLag2,
          d.cpuDiff,
          d.hourSin,
          d.hourCos,
          d.dayOfWeekSin || 0,
          d.dayOfWeekCos || 0,
          specs.cpuCores || 4,
          specs.ramTotalGb || 8,
        ])
      )
      targets.push([data[i + windowSize - 1].hoursToFailure])
    }
    return { sequences, targets }
  }

  private shouldRetrain(device: Device, anomalyScore: number): boolean {
    if (!device.lastTrainedAt) return true

    const hoursSinceLastTrain = DateTime.now().diff(device.lastTrainedAt, 'hours').hours

    if (anomalyScore > 0.7) return hoursSinceLastTrain >= 1
    if (anomalyScore > 0.4) return hoursSinceLastTrain >= 4
    return hoursSinceLastTrain >= 12
  }

  private processMetrics(rawMetrics: MetricHistory[], specs: MlSpecs) {
    const rollingWindow = mlConfig.data.rollingAvgWindow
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

    let sortedVals = Object.values(grouped).sort((a, b) => a.timestamp - b.timestamp)

    // Apply Rolling Average Smoothing
    if (sortedVals.length >= rollingWindow) {
      sortedVals = sortedVals.map((val, i, arr) => {
        if (i < rollingWindow - 1) return val
        const window = arr.slice(i - rollingWindow + 1, i + 1)
        return {
          ...val,
          cpu: window.reduce((a, b) => a + (b.cpu || mlConfig.defaults.cpu), 0) / rollingWindow,
          memory:
            window.reduce((a, b) => a + (b.memory || mlConfig.defaults.memory), 0) / rollingWindow,
        }
      })
    }

    const results: any[] = []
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

      // Lag Features
      const cpuLag1 = i > 0 ? sortedVals[i - 1].cpu || cpu : cpu
      const cpuLag2 = i > 1 ? sortedVals[i - 2].cpu || cpuLag1 : cpuLag1
      const memLag1 = i > 0 ? sortedVals[i - 1].memory || memory : memory
      const memLag2 = i > 1 ? sortedVals[i - 2].memory || memLag1 : memLag1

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

      // Diff Feature
      const cpuDiff = cpu - forecastCpu

      // Cyclical Time Encoding
      const hourRad = (2 * Math.PI * g.hour) / 24
      const dayRad = (2 * Math.PI * g.dayOfWeek) / 7
      const hourSin = Math.sin(hourRad)
      const hourCos = Math.cos(hourRad)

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
        disk * mlConfig.longevity.stressDiskWeight +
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
        cpuLag1,
        cpuLag2,
        memLag1,
        memLag2,
        cpuDiff,
        hourSin,
        hourCos,
        capacity,
        dayOfWeekSin: Math.sin(dayRad),
        dayOfWeekCos: Math.cos(dayRad),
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

    if (groupedData.length < WINDOW_SIZE + 5) return null

    // 1. Train LSTM Crash Predictor ---
    const { sequences, targets } = this.createSequences(groupedData, WINDOW_SIZE, specs)

    // Faster Flattening using Float32Array (Reduces GC pressure)
    const flattenedSequences = new Float32Array(sequences.length * WINDOW_SIZE * FEATURE_COUNT)
    let offset = 0
    for (const seq of sequences) {
      for (const row of seq) {
        flattenedSequences.set(row, offset)
        offset += FEATURE_COUNT
      }
    }

    const scaler = new DataScaler(FEATURE_COUNT)
    scaler.fit(flattenedSequences)

    // Update Cache
    MlPredictionService.scalerCache.set(deviceId.toString(), scaler)

    const scaledSequences = sequences.map((seq) => scaler.transform(seq))

    const model = tf.sequential()
    // Stacked LSTM Architecture for deeper temporal hierarchical learning
    model.add(
      tf.layers.lstm({
        units: 32,
        inputShape: [WINDOW_SIZE, FEATURE_COUNT],
        returnSequences: true,
        recurrentInitializer: 'glorotUniform',
      })
    )
    model.add(tf.layers.dropout({ rate: 0.1 }))
    model.add(
      tf.layers.lstm({
        units: 16,
        returnSequences: false,
        recurrentInitializer: 'glorotUniform',
      })
    )
    model.add(tf.layers.dropout({ rate: 0.1 }))
    model.add(tf.layers.dense({ units: 8, activation: 'relu' }))
    model.add(tf.layers.dense({ units: 1 }))

    model.compile({
      optimizer: tf.train.adam(0.001),
      loss: 'meanSquaredError',
    })

    const xs = tf.tensor3d(scaledSequences)
    const ys = tf.tensor2d(targets)

    try {
      await model.fit(xs, ys, {
        epochs: 100,
        verbose: 0,
        validationSplit: 0.1,
        callbacks: [
          tf.callbacks.earlyStopping({
            monitor: 'val_loss',
            patience: 10,
          }),
        ],
        yieldEvery: 'epoch',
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

    // --- 2. Capacity Model (2nd Degree Polynomial) ---
    const capX = groupedData.map((d: any) => d.timestamp - groupedData[0].timestamp)
    const capY = groupedData.map((d: any) => d.capacity)

    // Polynomial Regression Degree 2: y = a*x^2 + b*x + c
    const n = capX.length
    let sumX = 0,
      sumX2 = 0,
      sumX3 = 0,
      sumX4 = 0,
      sumY = 0,
      sumXY = 0,
      sumX2Y = 0
    for (let i = 0; i < n; i++) {
      const x = capX[i]
      const y = capY[i]
      const x2 = x * x
      sumX += x
      sumX2 += x2
      sumX3 += x2 * x
      sumX4 += x2 * x2
      sumY += y
      sumXY += x * y
      sumX2Y += x2 * y
    }

    // Solve the system of linear equations using Cramer's rule or basic elimination
    // [ sumX4 sumX3 sumX2 ] [ a ]   [ sumX2Y ]
    // [ sumX3 sumX2 sumX  ] [ b ] = [ sumXY  ]
    // [ sumX2 sumX  n     ] [ c ]   [ sumY   ]

    const det =
      sumX4 * (sumX2 * n - sumX * sumX) -
      sumX3 * (sumX3 * n - sumX * sumX2) +
      sumX2 * (sumX3 * sumX - sumX2 * sumX2)

    let a = 0,
      b = 0,
      c = 0

    if (Math.abs(det) > 1e-12) {
      a =
        (sumX2Y * (sumX2 * n - sumX * sumX) -
          sumXY * (sumX3 * n - sumX * sumX2) +
          sumY * (sumX3 * sumX - sumX2 * sumX2)) /
        det
      b =
        (sumX4 * (sumXY * n - sumY * sumX) -
          sumX3 * (sumX2Y * n - sumY * sumX2) +
          sumX2 * (sumX2Y * sumX - sumXY * sumX2)) /
        det
      c =
        (sumX4 * (sumX2 * sumY - sumX * sumXY) -
          sumX3 * (sumX3 * sumY - sumX * sumX2Y) +
          sumX2 * (sumX3 * sumXY - sumX2 * sumX2Y)) /
        det
    } else {
      // Fallback to Linear if poly fails
      b = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX)
      c = (sumY - b * sumX) / n
    }

    const capModelPath = await this.getCapacityModelPath(deviceId)
    await writeFile(capModelPath, JSON.stringify({ a, b, c, firstTs: groupedData[0].timestamp }))

    // Update last trained timestamp
    device.lastTrainedAt = DateTime.now()
    await device.save()

    // --- 3. Train LSTM Autoencoder (The Critic) ---
    const aeModel = tf.sequential()
    // Encoder: Compress temporal patterns
    aeModel.add(
      tf.layers.lstm({
        units: 32,
        inputShape: [WINDOW_SIZE, FEATURE_COUNT],
        returnSequences: false,
        recurrentInitializer: 'glorotUniform',
      })
    )
    aeModel.add(tf.layers.repeatVector({ n: WINDOW_SIZE }))
    // Decoder: Reconstruct sequence
    aeModel.add(
      tf.layers.lstm({ units: 32, returnSequences: true, recurrentInitializer: 'glorotUniform' })
    )
    aeModel.add(tf.layers.timeDistributed({ layer: tf.layers.dense({ units: FEATURE_COUNT }) }))

    aeModel.compile({
      optimizer: tf.train.adam(0.001),
      loss: 'meanSquaredError',
    })

    const aeXs = tf.tensor3d(scaledSequences)
    try {
      await aeModel.fit(aeXs, aeXs, {
        epochs: 50,
        verbose: 0,
        validationSplit: 0.1,
        yieldEvery: 'epoch',
      })
    } finally {
      aeXs.dispose()
    }

    const aePath = await this.getAutoencoderPath(deviceId)
    await aeModel.save(nodeFileSystem(aePath))
    // Save the same scaler used for both models (they share the same 21 features)
    await writeFile(`${aePath}/scaler.json`, JSON.stringify(scaler.toJSON()))

    // Note: We return the model instance; the caller (predictForDevice)
    // is responsible for disposing it after use.
    return { model, a, b, c, aeModel }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) await device.load('spec')
    const specs = {
      cpuCores: Number(device.spec?.cpuCores) || 4,
      ramTotalGb: Number(device.spec?.ramTotalGb) || 8,
    }

    const modelPath = await this.getModelPath(device.id)
    const capModelPath = await this.getCapacityModelPath(device.id)
    const aeModelPath = await this.getAutoencoderPath(device.id)

    let model: tf.LayersModel | null = null
    let aeModel: tf.LayersModel | null = null
    let scaler: DataScaler | null = null
    let capData: any
    let profileData: Record<number, number> = {}

    try {
      // 1. Parallel Fetching (Async Parallel)
      const [history, capFileContent, fetchedProfile] = await Promise.all([
        this.getMetrics(device.id),
        this.fileExists(capModelPath).then((exists) =>
          exists ? readFile(capModelPath, 'utf-8') : null
        ),
        this.getProfile(device.id),
      ])

      profileData = fetchedProfile

      // 2. In-Memory Caching logic
      const crashCacheKey = `${device.id}_crash`
      const aeCacheKey = `${device.id}_ae`
      const scalerCacheKey = device.id.toString()

      model = MlPredictionService.modelCache.get(crashCacheKey) || null
      aeModel = MlPredictionService.modelCache.get(aeCacheKey) || null
      scaler = MlPredictionService.scalerCache.get(scalerCacheKey) || null

      if (model && aeModel) {
        // Cache Hit: Update order (Mark as most recently used)
        this.updateCacheOrder(crashCacheKey, model)
        this.updateCacheOrder(aeCacheKey, aeModel)
      }

      if (!model || !aeModel || !scaler) {
        try {
          if (!(await this.fileExists(path.join(modelPath, 'model.json')))) {
            const trained = await this.trainForDevice(device.id)
            if (trained) {
              model = trained.model
              aeModel = trained.aeModel
              // Update Cache
              MlPredictionService.modelCache.set(crashCacheKey, model)
              MlPredictionService.modelCache.set(aeCacheKey, aeModel)
              this.manageCacheLimit()
              // Scaler should be in cache now after training
              scaler = MlPredictionService.scalerCache.get(scalerCacheKey) || null
            }
          } else {
            model = await tf.loadLayersModel(nodeFileSystem(modelPath))
            aeModel = await tf.loadLayersModel(nodeFileSystem(aeModelPath))
            scaler = DataScaler.fromJSON(
              JSON.parse(await readFile(path.join(modelPath, 'scaler.json'), 'utf-8'))
            )
            // Update cache
            MlPredictionService.modelCache.set(crashCacheKey, model)
            MlPredictionService.modelCache.set(aeCacheKey, aeModel)
            this.manageCacheLimit()
            MlPredictionService.scalerCache.set(scalerCacheKey, scaler)
          }

          if (capFileContent) {
            capData = JSON.parse(capFileContent)
          }
        } catch (e) {
          logger.error(`Failed to load models for device ${device.id}: ${e.message}`)
          const trained = await this.trainForDevice(device.id)
          if (!trained) return null
          model = trained.model
          aeModel = trained.aeModel
          // Update Cache
          MlPredictionService.modelCache.set(crashCacheKey, model)
          MlPredictionService.modelCache.set(aeCacheKey, aeModel)
          this.manageCacheLimit()
          scaler = MlPredictionService.scalerCache.get(scalerCacheKey) || null
          capData = { a: trained.a, b: trained.b, c: trained.c, firstTs: Date.now() }
        }
      } else {
        if (capFileContent) {
          capData = JSON.parse(capFileContent)
        }
      }

      if (!model || !aeModel || !scaler || !capData) return null

      const now = new Date()
      const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : mlConfig.defaults.cpu
      const memory = latestMetrics.memory?.value
        ? Number(latestMetrics.memory.value)
        : mlConfig.defaults.memory
      let disk = mlConfig.defaults.disk
      if (latestMetrics.disk) {
        const diskVal = Object.values(latestMetrics.disk).reduce(
          (acc: number, curr: any) => acc + Number(curr.value || 0),
          0
        ) as number
        disk = diskVal
      }

      const procStats = latestMetrics[MetricType.PROCESS_STATS] || {}
      const procCount = procStats.value ? Number(procStats.value) : mlConfig.defaults.procs
      const maxCpuProc = procStats.metadata?.max_cpu || mlConfig.defaults.maxCpuProc
      const maxMemProc = procStats.metadata?.max_mem || mlConfig.defaults.maxMemProc

      const netIn = latestMetrics[MetricType.NETWORK_IN]?.value || mlConfig.defaults.networkIn
      const netOut = latestMetrics[MetricType.NETWORK_OUT]?.value || mlConfig.defaults.networkOut

      // Forecast for input
      // We already have 'history' from the parallel Promise.all above
      const cpuHist = history
        .filter((m: any) => m.metricType === MetricType.CPU)
        .map((m: any) => Number(m.value))

      let forecastCpu = cpu
      let forecastMem = memory
      let forecastNetIn = netIn
      let forecastNetOut = netOut

      if (history.length > mlConfig.data.minHistoryForForecast) {
        const cpuTS = new DoubleExponentialSmoothing()
        cpuTS.fit(cpuHist)
        forecastCpu = Math.max(0, Math.min(100, cpuTS.predict(mlConfig.smoothing.forecastSteps)))

        const memHist = history
          .filter((m: any) => m.metricType === MetricType.MEMORY)
          .map((m: any) => Number(m.value))
        const memTS = new DoubleExponentialSmoothing()
        memTS.fit(memHist)
        forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))

        const netInHist = history
          .filter((m: any) => m.metricType === MetricType.NETWORK_IN)
          .map((m: any) => Number(m.value))
        const netInTS = new DoubleExponentialSmoothing()
        netInTS.fit(netInHist)
        forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))

        const netOutHist = history
          .filter((m: any) => m.metricType === MetricType.NETWORK_OUT)
          .map((m: any) => Number(m.value))
        const netOutTS = new DoubleExponentialSmoothing()
        netOutTS.fit(netOutHist)
        forecastNetOut = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))
      }

      const hourRad = (2 * Math.PI * now.getHours()) / 24
      const dayRad = (2 * Math.PI * now.getDay()) / 7
      const hourSin = Math.sin(hourRad)
      const hourCos = Math.cos(hourRad)
      const dayOfWeekSin = Math.sin(dayRad)
      const dayOfWeekCos = Math.cos(dayRad)

      // Lag Features (from current session history)
      const sortedHist = history.sort(
        (a: MetricHistory, b: MetricHistory) => a.collectedAt.toMillis() - b.collectedAt.toMillis()
      )
      const cpuLag1 = sortedHist.length > 0 ? Number(sortedHist[sortedHist.length - 1].value) : cpu
      const cpuLag2 =
        sortedHist.length > 1 ? Number(sortedHist[sortedHist.length - 2].value) : cpuLag1
      const memHistData = sortedHist.filter((m) => m.metricType === MetricType.MEMORY)
      const memLag1 =
        memHistData.length > 0 ? Number(memHistData[memHistData.length - 1].value) : memory
      const memLag2 =
        memHistData.length > 1 ? Number(memHistData[memHistData.length - 2].value) : memLag1

      const cpuDiff = cpu - forecastCpu

      // --- SEQUENCE PREPARATION FOR LSTM ---
      // We need last WINDOW_SIZE processed data points
      const processedHistory = this.processMetrics(history, specs)

      if (processedHistory.length < WINDOW_SIZE) {
        // Fallback to repeating current state if history is too short (rare)
        const currentData = {
          cpu,
          memory,
          disk,
          procs: procCount,
          maxCP: maxCpuProc,
          maxMP: maxMemProc,
          netIn,
          netOut,
          forecastCpu,
          forecastMem,
          forecastNetIn,
          forecastNetOut,
          cpuLag1,
          cpuLag2,
          memLag1,
          memLag2,
          cpuDiff,
          hourSin,
          hourCos,
          dayOfWeekSin,
          dayOfWeekCos,
          cpuCores: specs.cpuCores,
          ramTotalGb: specs.ramTotalGb,
        }
        while (processedHistory.length < WINDOW_SIZE) processedHistory.unshift(currentData)
      }

      const recentSequence = processedHistory
        .slice(-WINDOW_SIZE)
        .map((d: any) => [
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
          d.cpuLag1,
          d.cpuLag2,
          d.memLag1,
          d.memLag2,
          d.cpuDiff,
          d.hourSin,
          d.hourCos,
          d.dayOfWeekSin || 0,
          d.dayOfWeekCos || 0,
          specs.cpuCores,
          specs.ramTotalGb,
        ])

      const scaledSequence = scaler.transform(recentSequence)

      let predictedHours = 0
      let reconstructionError = 0
      let isValidated = true

      if (!model || !aeModel) return null

      tf.tidy(() => {
        const inputTensor = tf.tensor3d([scaledSequence])

        // 1. Prediction
        const prediction = (model as tf.LayersModel).predict(inputTensor) as tf.Tensor
        predictedHours = prediction.dataSync()[0]

        // 2. Autoencoder Validation (Input Validation)
        const decoded = (aeModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
        const originalArr = inputTensor.dataSync()
        const decodedArr = decoded.dataSync()

        // Calculate MSE (Reconstruction Error)
        let sumSqDiff = 0
        for (let i = 0; i < originalArr.length; i++) {
          sumSqDiff += Math.pow(originalArr[i] - decodedArr[i], 2)
        }
        reconstructionError = sumSqDiff / originalArr.length
      })

      // --- 3. DYNAMIC BASELINE ANOMALY DETECTION ---
      const expectedError = profileData[now.getHours()] ?? (mlConfig.validation?.threshold || 0.1)

      // Anomaly is flagged if current error deviates meaningfully from its own hourly baseline
      // OR exceeds the absolute global threshold.
      const isBaslineAnomaly = reconstructionError > expectedError * 2.5
      const isGlobalAnomaly = reconstructionError > (mlConfig.validation?.threshold || 0.15)

      if (isBaslineAnomaly || isGlobalAnomaly) {
        isValidated = false
      }

      // Update baseline profile (Self-Learning)
      if (isValidated) {
        this.updateProfile(device.id, now.getHours(), reconstructionError).catch(() => {})
      }

      predictedHours = Math.max(1, Math.min(predictedHours, mlConfig.longevity.baseLifeDays * 24))

      // 3. Manual Stress Validation (Output Validation)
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
        (forecastCpu || 0) * (mlConfig.longevity.stressCpuWeight || 0.05) +
        (forecastMem || 0) * (mlConfig.longevity.stressMemWeight || 0.05) +
        (disk || 0) * (mlConfig.longevity.stressDiskWeight || 0.02) +
        (procCount || 0) * (mlConfig.longevity.stressProcsWeight || 0.005) +
        ((Number(netIn || 0) + Number(netOut || 0)) / (mlConfig.defaults.netDivisor || 1048576)) *
          (mlConfig.longevity.stressNetWeight || 0.02)

      const safeBaseLife = (mlConfig.longevity.baseLifeDays || 365 * 3) * 24
      const sanityPredictedHours = safeBaseLife / Math.max(0.1, stress) / (penaltyMultiplier || 1)

      // --- 4. ENSEMBLE PREDICTION LOGIC ---
      // finalPrediction = 0.7 * neural + 0.3 * statistical
      const neuralPrediction = predictedHours
      const statisticalPrediction = sanityPredictedHours
      predictedHours = 0.7 * neuralPrediction + 0.3 * statisticalPrediction

      // --- ONNX Layer: Anomaly Detection (High-Performance Baseline) ---
      let anomalyScore = 0
      try {
        const anomalyModelPath = app.makePath('storage', 'models', 'anomaly_model.onnx')
        if (await this.fileExists(anomalyModelPath)) {
          if (!MlPredictionService.anomalySession) {
            MlPredictionService.anomalySession = await ort.InferenceSession.create(anomalyModelPath)
          }
          const session = MlPredictionService.anomalySession
          const feeds: any = {}
          // Use current features (last point of the sequence) for single-point ONNX model
          const currentFeatures = recentSequence[recentSequence.length - 1]
          const scaledFeatures = scaler.transform([currentFeatures])[0]
          const inputTensor = new ort.Tensor('float32', new Float32Array(scaledFeatures), [1, 21])
          feeds[session.inputNames[0]] = inputTensor
          const results = await session.run(feeds)
          const output = results[session.outputNames[0]]
          anomalyScore = Number(output.data[0])
        }
      } catch {
        // Gracefully ignore if ONNX model is missing or fails
      }

      // Capacity Prediction (Polynomial Degree 2)
      const tomorrowMillis = Date.now() + 24 * 3600000
      const x = tomorrowMillis - capData.firstTs
      let predictedCapacity = 0
      if (capData.a !== undefined) {
        predictedCapacity = Math.floor(capData.a * x * x + capData.b * x + capData.c)
      } else {
        predictedCapacity = Math.floor(capData.slope * x + capData.intercept)
      }
      predictedCapacity = Math.min(
        mlConfig.capacity.absoluteMaxUsers,
        Math.max(predictedCapacity, 0)
      )

      const predictedDate = new Date(Date.now() + predictedHours * 3600000)

      // Impact calculation with safety defaults
      const cpuImpact = (forecastCpu || 0) * (mlConfig.longevity.stressCpuWeight || 0.05)
      const memImpact = (forecastMem || 0) * (mlConfig.longevity.stressMemWeight || 0.05)
      const diskImpact = (disk || 0) * (mlConfig.longevity.stressDiskWeight || 0.02)
      const netImpact =
        (((netIn || 0) + (netOut || 0)) / (mlConfig.defaults.netDivisor || 1048576)) *
        (mlConfig.longevity.stressNetWeight || 0.02)

      const totalImpact = cpuImpact + memImpact + diskImpact + netImpact

      let featureImportance = {
        cpu: 25,
        memory: 25,
        disk: 25,
        network: 25,
      }

      if (totalImpact > 0) {
        featureImportance = {
          cpu: Number(((cpuImpact / totalImpact) * 100).toFixed(1)),
          memory: Number(((memImpact / totalImpact) * 100).toFixed(1)),
          disk: Number(((diskImpact / totalImpact) * 100).toFixed(1)),
          network: Number(((netImpact / totalImpact) * 100).toFixed(1)),
        }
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

      // Confidence Score Calculation
      let confidenceScore = Math.min(
        95,
        Math.max(20, 20 + ((basedOnDays - 1) * (95 - 20)) / (30 - 1))
      )

      // Apply Validation Penalties
      if (!isValidated) {
        // Reduce confidence by 15% to 40% based on reconstruction error severity
        const penalty = Math.min(40, 15 + reconstructionError * 100)
        confidenceScore = Math.max(5, confidenceScore - penalty)
      }

      // Consecutive Anomaly Logic
      if (anomalyScore > 0.85) {
        device.consecutiveAnomalies = (device.consecutiveAnomalies || 0) + 1
      } else {
        device.consecutiveAnomalies = 0
      }
      await device.save()

      const result = {
        predicted_hours: Number(predictedHours.toFixed(2)),
        predicted_days: Number((predictedHours / 24).toFixed(2)),
        predicted_date: predictedDate.toISOString(),
        predicted_users: predictedCapacity,
        status: this.calculateStatus(predictedHours, latestMetrics),
        anomaly_score: Number(anomalyScore.toFixed(2)),
        feature_importance: featureImportance,
        solutions: solutions.length > 0 ? solutions : undefined,
        based_on_data_days: basedOnDays,
        confidence_score: Number(confidenceScore.toFixed(1)),
        consecutive_anomalies: device.consecutiveAnomalies,
        trigger_heavy_logging:
          device.consecutiveAnomalies >= 3 || (!isValidated && reconstructionError > 0.5),
        total_rows: history.length,
        is_validated: isValidated,
        reconstruction_error: Number(reconstructionError.toFixed(4)),
        sanity_predicted_hours: Number(sanityPredictedHours.toFixed(2)),
        data_start_date:
          history.length > 0
            ? (history[0].collectedAt as any).toISO
              ? (history[0].collectedAt as any).toISO()
              : history[0].collectedAt
            : null,
        data_end_date:
          history.length > 0
            ? (history[history.length - 1].collectedAt as any).toISO
              ? (history[history.length - 1].collectedAt as any).toISO()
              : history[history.length - 1].collectedAt
            : null,
      }

      // Trigger Heavy Logging if needed (One-shot per incident)
      if (result.trigger_heavy_logging) {
        this.heavyLogging
          .trigger(device, {
            reconstruction_error: reconstructionError,
            anomaly_score: anomalyScore,
          })
          .catch((err) => logger.error(`HeavyLogging trigger background error: ${err.message}`))
      }

      // Persist to database
      device.latestPrediction = result
      device.lastPredictedAt = DateTime.now()
      await device.save()

      // Adaptive Retraining Schedule
      if (this.shouldRetrain(device, anomalyScore)) {
        // Run in background to not block current request
        this.trainForDevice(device.id).catch((err) =>
          logger.error(`Adaptive retraining failed for device ${device.id}: ${err.message}`)
        )
      }

      return result
    } finally {
      // Master Disposal: Ensure RAM is freed regardless of success or failure
      // We no longer dispose here as models are managed by the static cache.
      // Tensors are handled via tf.tidy() within the logic.
    }
  }

  private updateCacheOrder(key: string, model: tf.LayersModel) {
    MlPredictionService.modelCache.delete(key)
    MlPredictionService.modelCache.set(key, model)
  }

  private manageCacheLimit() {
    // Each device has 2 models (crash, ae).
    const limit = MlPredictionService.MAX_CACHED_DEVICES * 2
    if (MlPredictionService.modelCache.size <= limit) return

    // Evict oldest (Map maintains insertion order)
    const keys = Array.from(MlPredictionService.modelCache.keys())
    const oldestKey = keys[0]

    if (oldestKey) {
      // Extract device ID from key (e.g., "4_crash" -> "4")
      const deviceIdPrefix = oldestKey.split('_')[0]
      const relatedKeys = [`${deviceIdPrefix}_crash`, `${deviceIdPrefix}_ae`]

      for (const k of relatedKeys) {
        const model = MlPredictionService.modelCache.get(k)
        if (model) {
          try {
            model.dispose()
          } catch (e) {
            logger.error(`Error disposing model ${k}: ${e.message}`)
          }
          MlPredictionService.modelCache.delete(k)
        }
      }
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
          anomalyNote += ` Primary driver: CPU load irregularities. Check for scheduled heavy jobs or rogue background processes.`
        } else if (topFeature[0] === 'memory') {
          anomalyNote += ` Primary driver: Memory allocation spikes. Monitor for memory leaks or buffer overflows in active apps.`
        } else if (topFeature[0] === 'disk') {
          anomalyNote += ` Primary driver: High Disk I/O. Recommendation: Check log rotation policy, clear temp files, or verify DB indexing.`
        } else if (topFeature[0] === 'network') {
          anomalyNote += ` Primary driver: Unusual network spike. Investigate for potential DDoS, bulk data transfers, or backup syncs.`
        }
      } else {
        anomalyNote += ` Multiple minor factors are contributing to this instability. Perform a full system check.`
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

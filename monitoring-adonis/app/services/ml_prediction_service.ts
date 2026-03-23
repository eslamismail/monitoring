import { Worker } from 'node:worker_threads'
import path from 'node:path'
import { writeFile, readFile, unlink, access, rm } from 'node:fs/promises'
import * as tf from '@tensorflow/tfjs'
import * as ort from 'onnxruntime-node'
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'

import Alert from '#models/alert'
import Device from '#models/device'
import Incident from '#models/incident'
import BroadcastService from '#services/broadcast_service'
import HeavyLoggingService from '#services/heavy_logging_service'
import IncidentsService from '#services/incidents_service'
import AlertEngineService from '#services/alert_engine_service'
import PredictionHistory from '#models/prediction_history'
import StorageService from '#services/storage_service'

import { MetricType } from '../enums/metric_type.js'
import { IncidentStatus } from '../enums/incident_status.js'
import { AlertOperator, AlertSeverity } from '../enums/alert_enums.js'
import { DataScaler } from './ml/data_scaler.js'
import { nodeFileSystem } from './ml/node_fs_handler.js'
import { DoubleExponentialSmoothing } from './ml/double_exponential_smoothing.js'
import {
  WINDOW_SIZE,
  FEATURE_COUNT,
  processMetrics,
  MlSpecs,
  MetricHistory,
  sanitizeMetric,
  normalizeMetricValue,
} from './ml/ml_helpers.js'

// Configuration
import { mlConfig } from '../../config/ml.js'

@inject()
export default class MlPredictionService {
  private onnxSessionCache: Map<string, ort.InferenceSession> = new Map()
  private modelCache: Map<string, tf.LayersModel> = new Map()
  private scalerCache: Map<number, DataScaler> = new Map()
  private readonly MAX_CACHED_DEVICES = 20
  private activeTrainingWorkers = 0
  private readonly MAX_CONCURRENT_TRAININGS = 1
  private trainingQueue: (() => void)[] = []
  private loadingPromises: Map<string, Promise<any>> = new Map()

  constructor(
    private heavyLogging: HeavyLoggingService,
    private broadcast: BroadcastService,
    private incidentsService: IncidentsService,
    private alertEngine: AlertEngineService,
    private storage: StorageService
  ) {}

  private async fileExists(path: string) {
    try {
      await access(path)
      return true
    } catch {
      return false
    }
  }

  private async ensureModelsDir() {
    const modelsDir = this.storage.getModelsPath()
    await this.storage.ensureDir(modelsDir)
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

    // Cap the error to prevent single outliers from ruining the profile
    const cappedError = Math.min(error, (mlConfig.validation?.threshold || 0.15) * 5)

    // Slow EMA update for the baseline profile
    profile[hour] = currentAvg * 0.99 + cappedError * 0.01
    await writeFile(await this.getProfilePath(deviceId), JSON.stringify(profile))
  }

  private async acquireTrainingSlot(): Promise<void> {
    if (this.activeTrainingWorkers < this.MAX_CONCURRENT_TRAININGS) {
      this.activeTrainingWorkers++
      return Promise.resolve()
    }
    return new Promise((resolve) => this.trainingQueue.push(resolve))
  }

  private releaseTrainingSlot(): void {
    this.activeTrainingWorkers--
    const next = this.trainingQueue.shift()
    if (next) {
      this.activeTrainingWorkers++
      next()
    }
  }

  /**
   * Delete models and their associated config files.
   */
  async deleteModels(deviceId: number) {
    const modelPath = await this.getModelPath(deviceId)
    const capModelPath = await this.getCapacityModelPath(deviceId)
    const aeModelPath = await this.getAutoencoderPath(deviceId)

    // Clear in-memory cache
    this.modelCache.delete(`${deviceId}_crash`)
    this.modelCache.delete(`${deviceId}_ae`)
    this.scalerCache.delete(deviceId)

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

  /**
   * Ensures a generic AI Anomaly alert exists for a device.
   */
  private async getOrCreateAiAlert(device: Device): Promise<Alert> {
    const existing = await Alert.query()
      .where('user_id', device.user_id!)
      .where('metric_type', MetricType.AI_ANOMALY)
      .first()

    if (existing) return existing

    return await Alert.create({
      name: 'AI Anomaly Detector',
      user_id: device.user_id,
      metric_type: MetricType.AI_ANOMALY,
      operator: AlertOperator.GT,
      threshold: 0.8, // Default threshold for the alert record
      severity: AlertSeverity.WARNING,
      is_active: true,
    })
  }

  public async getMetrics(deviceId: number): Promise<MetricHistory[]> {
    const historyDays = mlConfig.data.historyDays
    const thirtyDaysAgo = DateTime.now().minus({ days: historyDays }).toSQL()

    // Using Raw Database Query for performance and lower memory overhead
    const metrics = await db
      .from('metrics')
      .select('collected_at', 'metric_type', 'value', 'metadata')
      .where('device_id', deviceId)
      .andWhere('collected_at', '>=', thirtyDaysAgo!)
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
      ])
      .orderBy('collected_at', 'asc')

    return metrics.map((row) => {
      // Handle JSON parsing if the driver doesn't do it automatically
      const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata
      const processedValue = normalizeMetricValue(row.metric_type, row.value, metadata)

      return {
        collected_at:
          row.collected_at instanceof Date
            ? DateTime.fromJSDate(row.collected_at)
            : row.collected_at,
        metric_type: row.metric_type,
        value: processedValue,
        metadata: metadata || {},
      }
    })
  }

  private shouldRetrain(device: Device, anomalyScore: number): boolean {
    if (!device.last_trained_at) return true

    const hoursSinceLastTrain = DateTime.now().diff(device.last_trained_at, 'hours').hours

    if (anomalyScore > 0.7) return hoursSinceLastTrain >= 1
    if (anomalyScore > 0.4) return hoursSinceLastTrain >= 4
    return hoursSinceLastTrain >= 12
  }

  async trainForDevice(deviceId: number) {
    const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()
    const specs: MlSpecs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      storage_total_gb: Number(device.spec?.storage_total_gb) || 100,
    }

    const rawMetricsAtMain = await this.getMetrics(deviceId)
    // 1. Sanitize Data (Outlier Removal)
    const sanitizedMetrics = rawMetricsAtMain.filter(sanitizeMetric)

    // Log the drop rate
    if (sanitizedMetrics.length < rawMetricsAtMain.length) {
      logger.debug(
        `[MlPredictionService] Filtered out ${
          rawMetricsAtMain.length - sanitizedMetrics.length
        } outliers for device ${deviceId}`
      )
    }

    // 2. Minimum Volume Check (Aggregated points)
    const groupedDataCount = Math.floor(sanitizedMetrics.length / 5) // Rough estimate of 5m buckets
    if (groupedDataCount < mlConfig.data.minHistoryForTraining) {
      logger.warn(
        `[MlPredictionService] Insufficient data for device ${deviceId}: ${groupedDataCount} < ${mlConfig.data.minHistoryForTraining} samples`
      )
      return { success: false, error: 'Insufficient data for robust training' }
    }

    // 3. Scaler Persistence Check (Reuse for 1 week)
    const modelPath = await this.getModelPath(deviceId)
    const scalerPath = path.join(modelPath, 'scaler.json')
    let existingScaler = null

    if (await this.fileExists(scalerPath)) {
      const { stat } = await import('node:fs/promises')
      const fileInfo = await stat(scalerPath)
      const diffDays = DateTime.now().diff(DateTime.fromJSDate(fileInfo.mtime), 'days').days

      if (diffDays < 7) {
        try {
          existingScaler = JSON.parse(await readFile(scalerPath, 'utf-8'))
          logger.debug(`[MlPredictionService] Reusing existing scaler for device ${deviceId}`)
        } catch {
          // Ignore parse errors, will fit new one
        }
      }
    }

    // Serialize Luxon DateTime to ISO string for worker safety
    const serializableMetrics = sanitizedMetrics.map((m: any) => ({
      ...m,
      collected_at: m.collected_at ? m.collected_at.toISO() : null,
    }))

    const capacityModelPath = await this.getCapacityModelPath(deviceId)
    const aeModelPath = await this.getAutoencoderPath(deviceId)

    logger.debug(
      `[MlPredictionService] Offloading training for device ${deviceId} to Worker Thread...`
    )

    await this.acquireTrainingSlot()

    try {
      return await new Promise((resolve) => {
        const timeoutMillis = 120 * 60 * 1000 // Reduced to 120 minutes
        const timeout = setTimeout(() => {
          worker.terminate()
          logger.error(
            `[MlPredictionService] Training worker for device ${deviceId} timed out after 20m. terminating.`
          )
          resolve({ success: false, error: 'Training timed out' })
        }, timeoutMillis)

        const worker = new Worker(new URL('./ml/training_worker.js', import.meta.url), {
          workerData: {
            device_id: deviceId,
            specs,
            raw_metrics: serializableMetrics,
            model_path: modelPath,
            capacity_model_path: capacityModelPath,
            ae_model_path: aeModelPath,
            existing_scaler: existingScaler,
          },
        })

        worker.on('message', async (result) => {
          clearTimeout(timeout)
          if (result.success) {
            logger.debug(`[MlPredictionService] Worker completed training for device ${deviceId}`)
            if (result.scaler) {
              const scaler = DataScaler.fromJSON(result.scaler)
              this.scalerCache.set(deviceId, scaler)
            }
            device.last_trained_at = DateTime.now()
            await device.save()
            await this.resolveAiIncidents(
              device.id,
              'Auto-resolved after successful model training'
            )
            resolve({ success: true })
          } else {
            logger.warn(
              `[MlPredictionService] Worker training skipped for device ${deviceId}: ${result.error}`
            )
            resolve({ success: false, error: result.error })
          }
        })

        worker.on('error', (err) => {
          clearTimeout(timeout)
          logger.error(
            `[MlPredictionService] Worker Thread Error for device ${deviceId}: ${err.message}`
          )
          resolve({ success: false, error: err.message })
        })

        worker.on('exit', (code) => {
          clearTimeout(timeout)
          if (code !== 0) {
            logger.error(`[MlPredictionService] Worker Thread exited with code ${code}`)
            resolve({ success: false, error: `Worker exited with code ${code}` })
          }
        })
      })
    } finally {
      this.releaseTrainingSlot()
    }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) await device.load('spec')
    const specs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      storage_total_gb: Number(device.spec?.storage_total_gb) || 100,
    }

    const modelPath = await this.getModelPath(device.id)
    const capModelPath = await this.getCapacityModelPath(device.id)
    const aeModelPath = await this.getAutoencoderPath(device.id)

    let crashModel: tf.LayersModel | null = null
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
      crashModel = this.modelCache.get(`${device.id}_crash`) || null
      aeModel = this.modelCache.get(`${device.id}_ae`) || null
      scaler = this.scalerCache.get(device.id) || null

      if (crashModel && aeModel) {
        // Cache Hit: Update order (Mark as most recently used)
        this.updateCacheOrder(`${device.id}_crash`, crashModel)
        this.updateCacheOrder(`${device.id}_ae`, aeModel)
      }

      if (!crashModel || !aeModel || !scaler) {
        const cacheKey = device.id.toString()
        if (this.loadingPromises.has(cacheKey)) {
          await this.loadingPromises.get(cacheKey)
          crashModel = this.modelCache.get(`${device.id}_crash`) || null
          aeModel = this.modelCache.get(`${device.id}_ae`) || null
          scaler = this.scalerCache.get(device.id) || null
        }

        if (!crashModel || !aeModel || !scaler) {
          const loadTask = (async () => {
            try {
              // If model doesn't exist, try to train
              if (!(await this.fileExists(path.join(modelPath, 'model.json')))) {
                logger.info(
                  `[MlPredictionService] Triggering first-time training for device ${device.id}...`
                )
                await this.trainForDevice(device.id)
              }

              // Double check file existence
              const modelJsonPath = path.join(modelPath, 'model.json')
              const aeJsonPath = path.join(aeModelPath, 'model.json')
              const scalerJsonPath = path.join(modelPath, 'scaler.json')

              if (
                !(await this.fileExists(modelJsonPath)) ||
                !(await this.fileExists(aeJsonPath)) ||
                !(await this.fileExists(scalerJsonPath))
              ) {
                return
              }

              // Reload from disk
              const [loadedCrashModel, loadedAe, loadedScalerData, loadedCapData] =
                await Promise.all([
                  tf.loadLayersModel(nodeFileSystem(modelPath)),
                  tf.loadLayersModel(nodeFileSystem(aeModelPath)),
                  readFile(scalerJsonPath, 'utf-8'),
                  this.fileExists(capModelPath).then(async (exists) =>
                    exists ? JSON.parse(await readFile(capModelPath, 'utf8')) : null
                  ),
                ])

              crashModel = loadedCrashModel
              aeModel = loadedAe
              scaler = DataScaler.fromJSON(loadedScalerData)
              capData = loadedCapData

              // Update Cache (use composite keys to avoid collision)
              this.modelCache.set(`${device.id}_crash`, crashModel)
              this.modelCache.set(`${device.id}_ae`, aeModel)
              this.scalerCache.set(device.id, scaler)
              this.manageCacheLimit()
            } catch (e: any) {
              logger.error(
                `[MlPredictionService] Failed to load/train models for device ${device.id}: ${e.message}`
              )
            }
          })()

          this.loadingPromises.set(cacheKey, loadTask)
          try {
            await loadTask
          } finally {
            this.loadingPromises.delete(cacheKey)
          }
        }
      } else {
        // Cache Hit: Still need capData if not fetched
        if (capFileContent) {
          capData = JSON.parse(capFileContent)
        }
      }

      if (!crashModel || !aeModel || !scaler || !capData) return null

      const now = new Date()
      const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : mlConfig.defaults.cpu

      // Memory: use metadata for accurate percentage if available
      let memory = mlConfig.defaults.memory
      if (latestMetrics.memory) {
        memory = normalizeMetricValue(
          MetricType.MEMORY,
          latestMetrics.memory.value,
          latestMetrics.memory.metadata
        )
      }

      // Disk: use metadata for accurate percentage, averaged across partitions
      let disk = mlConfig.defaults.disk
      if (latestMetrics.disk) {
        const diskPartitions = Object.values(latestMetrics.disk) as any[]
        if (diskPartitions.length > 0) {
          let percentSum = 0
          let count = 0
          for (const part of diskPartitions) {
            percentSum += normalizeMetricValue(MetricType.DISK, part.value, part.metadata)
            count++
          }
          disk = count > 0 ? percentSum / count : mlConfig.defaults.disk
        }
      }

      const procStats = latestMetrics[MetricType.PROCESS_STATS] || {}
      const procCount = procStats.value ? Number(procStats.value) : mlConfig.defaults.procs
      const maxCpuProc = procStats.metadata?.max_cpu || mlConfig.defaults.maxCpuProc
      // max_mem is in bytes, convert to MB for display
      const maxMemProc = procStats.metadata?.max_mem
        ? Number(procStats.metadata.max_mem)
        : mlConfig.defaults.maxMemProc

      // Network: values are divided by netDivisor to get MB/s
      const divisor = mlConfig.defaults.netDivisor || 1048576
      const netIn =
        (Number(latestMetrics[MetricType.NETWORK_IN]?.value) || mlConfig.defaults.networkIn) /
        divisor
      const netOut =
        (Number(latestMetrics[MetricType.NETWORK_OUT]?.value) || mlConfig.defaults.networkOut) /
        divisor

      // Forecast for input
      // We already have 'history' from the parallel Promise.all above
      const cpuHist = history
        .filter((m: any) => m.metric_type === MetricType.CPU)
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
          .filter((m: any) => m.metric_type === MetricType.MEMORY)
          .map((m: any) => Number(m.value))
        const memTS = new DoubleExponentialSmoothing()
        memTS.fit(memHist)
        forecastMem = Math.max(0, Math.min(100, memTS.predict(mlConfig.smoothing.forecastSteps)))

        const netInHist = history
          .filter((m: any) => m.metric_type === MetricType.NETWORK_IN)
          .map((m: any) => Number(m.value) / divisor)
        const netInTS = new DoubleExponentialSmoothing()
        netInTS.fit(netInHist)
        forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))

        const netOutHist = history
          .filter((m: any) => m.metric_type === MetricType.NETWORK_OUT)
          .map((m: any) => Number(m.value) / divisor)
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

      // Lag Features (from current session history, filtered by type)
      const sortedHist = history.sort((a, b) => {
        const timeA =
          typeof a.collected_at === 'number'
            ? a.collected_at
            : a.collected_at.toMillis?.() || DateTime.fromISO(a.collected_at).toMillis()
        const timeB =
          typeof b.collected_at === 'number'
            ? b.collected_at
            : b.collected_at.toMillis?.() || DateTime.fromISO(b.collected_at).toMillis()
        return timeA - timeB
      })
      const cpuHistData = sortedHist.filter((m) => m.metric_type === MetricType.CPU)
      const cpuLag1 =
        cpuHistData.length > 0 ? Number(cpuHistData[cpuHistData.length - 1].value) : cpu
      const cpuLag2 =
        cpuHistData.length > 1 ? Number(cpuHistData[cpuHistData.length - 2].value) : cpuLag1
      const memHistData = sortedHist.filter((m) => m.metric_type === MetricType.MEMORY)
      const memLag1 =
        memHistData.length > 0 ? Number(memHistData[memHistData.length - 1].value) : memory
      const memLag2 =
        memHistData.length > 1 ? Number(memHistData[memHistData.length - 2].value) : memLag1

      const cpuDiff = cpu - forecastCpu

      // --- SEQUENCE PREPARATION FOR LSTM ---
      if (!crashModel || !aeModel) return null

      // Determine model's required window size dynamically to avoid shape mismatch
      const modelWindowSize = (crashModel as tf.LayersModel).inputs[0].shape[1] || WINDOW_SIZE

      // We need last modelWindowSize processed data points
      const processedHistory = processMetrics(history, specs)

      if (processedHistory.length < modelWindowSize) {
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
          storage_total_gb: specs.storage_total_gb,
          cpu_cores: specs.cpu_cores,
          ram_total_gb: specs.ram_total_gb,
        }
        while (processedHistory.length < modelWindowSize) processedHistory.unshift(currentData)
      }

      const recentSequence = processedHistory
        .slice(-modelWindowSize)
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
          specs.storage_total_gb,
          specs.cpu_cores,
          specs.ram_total_gb,
        ])

      const scaledSequence = scaler.transform(recentSequence)

      let predictedHours = 0
      let reconstructionError = 0
      let isValidated = true

      tf.tidy(() => {
        const inputTensor = tf.tensor3d([scaledSequence])

        // 1. Prediction
        const prediction = (crashModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
        // Reverse the log1p transform applied during training
        predictedHours = Math.expm1(prediction.dataSync()[0])

        // 2. Autoencoder Validation (Input Validation)
        const decoded = (aeModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
        const originalArr = inputTensor.dataSync()
        const decodedArr = decoded.dataSync()

        // Calculate MSE (Reconstruction Error)
        let sumSqDiff = 0
        for (let i = 0; i < originalArr.length; i++) {
          sumSqDiff += Math.pow(originalArr[i] - decodedArr[i], 2)
        }
        reconstructionError = originalArr.length > 0 ? sumSqDiff / originalArr.length : 0
        if (reconstructionError > 5.0) {
          logger.warn(
            `[MlPredictionService] Extreme reconstruction error (${reconstructionError.toFixed(
              4
            )}) for device ${device.id}. Data distribution may have shifted significantly.`
          )
        }
      })

      // --- Calculate Confidence Score early for Dynamic Ensemble ---
      const thirtyDaysAgo = new Date(Date.now() - mlConfig.data.historyDays * 24 * 60 * 60 * 1000)
      const diffResult = await db
        .from('metrics')
        .where('device_id', device.id)
        .where('collected_at', '>=', thirtyDaysAgo)
        .select(db.raw('DATEDIFF(MAX(collected_at), MIN(collected_at)) + 1 as diff_days'))
        .first()

      const basedOnDays = diffResult?.diff_days ? Number(diffResult.diff_days) : 0

      // 1. Days Weight (Logistic Growth: Goal 50% @ 5d, 85% @ 14d, 95% @ 21d)
      const daysWeight = Math.min(1, basedOnDays / 21)
      let confidenceScore = 20 + daysWeight * 75

      // 2. Stability Factor based on Reconstruction Error
      const stabilityFactor =
        reconstructionError < (mlConfig.validation?.threshold || 0.1) ? 1.1 : 0.8
      confidenceScore *= stabilityFactor

      // 3. Proportionate Penalty for Anomalies
      if (!isValidated || reconstructionError > (mlConfig.validation?.threshold || 0.15)) {
        const errorSeverity = Math.min(0.5, reconstructionError)
        const penaltyFactor = 1 - errorSeverity * 0.5
        confidenceScore *= penaltyFactor
      }

      // 4. Final Bounds
      confidenceScore = Math.min(95, Math.max(5, confidenceScore))

      // --- 3. DYNAMIC BASELINE ANOMALY DETECTION ---
      const expectedError = profileData[now.getHours()] ?? (mlConfig.validation?.threshold || 0.1)

      // Anomaly is flagged if current error deviates meaningfully from its own hourly baseline
      // OR exceeds the absolute global threshold.
      const isBaslineAnomaly = reconstructionError > expectedError * 2.5
      const isGlobalAnomaly = reconstructionError > (mlConfig.validation?.threshold || 0.15)

      if (isBaslineAnomaly || isGlobalAnomaly) {
        isValidated = false
      }

      // --- Manual Stress Validation (Output Validation) ---

      predictedHours = Math.max(1, Math.min(predictedHours, mlConfig.longevity.baseLifeDays * 24))

      // 3. Manual Stress Validation (Output Validation)
      let penaltyMultiplier = 1.0
      const criticalCpu = mlConfig.longevity.criticalCpuThreshold || 85
      const criticalMem = mlConfig.longevity.criticalMemThreshold || 85
      const criticalDisk = mlConfig.longevity.criticalDiskThreshold || 95

      if (forecastCpu > criticalCpu || forecastMem > criticalMem || disk > criticalDisk) {
        const excessCpu = Math.max(0, forecastCpu - criticalCpu)
        const excessMem = Math.max(0, forecastMem - criticalMem)

        // Logarithmic dampening instead of raw exponential to avoid crushing predictions
        const rawPenalty = Math.log1p(Math.max(excessCpu, excessMem)) * 0.5

        // Dampen penalty in the first 12 hours after hardware change
        // DeviceSpec has autoUpdate: true on updated_at
        const hardwareChangeHours = device.spec?.updated_at
          ? DateTime.now().diff(device.spec.updated_at, 'hours').hours
          : 24 // Assume stable if no spec or old spec

        if (hardwareChangeHours < 12) {
          const dampening = Math.max(0, hardwareChangeHours) / 12.0
          penaltyMultiplier = 1 + rawPenalty * dampening
          logger.debug(
            `[MlPredictionService] Dampening penalty for device ${
              device.id
            } due to recent hardware change (${hardwareChangeHours.toFixed(
              1
            )}h ago). Dampening: ${dampening.toFixed(2)}`
          )
        } else {
          penaltyMultiplier = 1 + rawPenalty
        }
      }

      const stress =
        1 +
        (forecastCpu || 0) * (mlConfig.longevity.stressCpuWeight || 0.05) +
        (forecastMem || 0) * (mlConfig.longevity.stressMemWeight || 0.05) +
        (disk || 0) * (mlConfig.longevity.stressDiskWeight || 0.02) +
        (procCount || 0) * (mlConfig.longevity.stressProcsWeight || 0.005) +
        (netIn + netOut) * (mlConfig.longevity.stressNetWeight || 0.02)

      const safeBaseLife = (mlConfig.longevity.baseLifeDays || 365 * 3) * 24
      const sanityPredictedHours = safeBaseLife / Math.max(0.1, stress) / (penaltyMultiplier || 1)

      // --- 4. ENSEMBLE PREDICTION LOGIC ---
      // finalPrediction = dynamic_weight * neural + (1 - dynamic_weight) * statistical
      const neuralPrediction = predictedHours
      const statisticalPrediction = sanityPredictedHours

      // Dynamic weighting: Trust neural more if confidence is high, but always keep a statistical baseline
      const neuralWeight = Math.max(0.3, Math.min(0.9, confidenceScore / 100))
      predictedHours = neuralWeight * neuralPrediction + (1 - neuralWeight) * statisticalPrediction

      // --- ONNX Layer: Anomaly Detection (High-Performance Baseline) ---
      let anomalyScore = 0
      try {
        const anomalyModelPath = path.join(this.storage.getModelsPath(), 'anomaly_model.onnx')
        if (await this.fileExists(anomalyModelPath)) {
          let session = this.onnxSessionCache.get(anomalyModelPath)
          if (!session) {
            session = await ort.InferenceSession.create(anomalyModelPath)
            this.onnxSessionCache.set(anomalyModelPath, session)
          }
          const feeds: any = {}
          // Use current features (last point of the sequence) for single-point ONNX model
          const currentFeatures = recentSequence[recentSequence.length - 1]
          const scaledFeatures = scaler.transform([currentFeatures])[0]
          const inputTensor = new ort.Tensor('float32', new Float32Array(scaledFeatures), [1, FEATURE_COUNT])
          feeds[session.inputNames[0]] = inputTensor
          const results = await session.run(feeds)
          const output = results[session.outputNames[0]]
          anomalyScore = Number(output.data[0])
        }
      } catch (onnxErr: any) {
        logger.error(
          `[MlPredictionService] ONNX Anomaly Model execution failed for device ${device.id}: ${onnxErr.message}`
        )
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
        ((netIn || 0) + (netOut || 0)) * (mlConfig.longevity.stressNetWeight || 0.02)

      const totalImpact = cpuImpact + memImpact + diskImpact + netImpact

      let featureImportance: {
        cpu: number
        memory: number
        disk: number
        network: number
        top_cause?: string
        cause_confidence?: number
      }

      // Feature index mapping based on ml_helpers.ts createSequences
      // 0: cpu, 1: memory, 2: disk, 3: procs, 4: maxCP, 5: maxMP, 6: netIn, 7: netOut,
      // 8: forecastCpu, 9: forecastMem, 10: forecastNetIn, 11: forecastNetOut,
      // 12: cpuLag1, 13: cpuLag2, 14: memLag1, 15: memLag2, 16: cpuDiff,
      // 17: hourSin, 18: hourCos, 19: dayOfWeekSin, 20: dayOfWeekCos,
      // 21: storage, 22: cores, 23: ram

      if (!isValidated || anomalyScore > 0.5) {
        // Calculate per-feature reconstruction error to identify cause
        const featureErrors = new Float32Array(24)
        tf.tidy(() => {
          const inputTensor = tf.tensor3d([scaledSequence])
          const decoded = (aeModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
          const originalArr = inputTensor.dataSync()
          const decodedArr = decoded.dataSync()

          // WINDOW_SIZE is 24, so we sum errors across the window for each feature
          for (let w = 0; w < 24; w++) {
            for (let f = 0; f < 24; f++) {
              const idx = w * 24 + f
              featureErrors[f] += Math.pow(originalArr[idx] - decodedArr[idx], 2)
            }
          }
        })

        // Grouping features into categories
        const categories = {
          'CPU Activity': [0, 4, 8, 12, 13, 16],
          'Memory Usage': [1, 5, 9, 14, 15],
          'Disk Usage': [2, 21],
          'Network Traffic': [6, 7, 10, 11],
          'System Load': [3],
          'Time Patterns': [17, 18, 19, 20],
        }

        const categoryErrors: Record<string, number> = {}
        let maxError = 0
        let topCategory = 'Internal Pattern Shift'

        for (const [name, indices] of Object.entries(categories)) {
          const avgError =
            indices.reduce((sum, idx) => sum + featureErrors[idx], 0) / indices.length
          categoryErrors[name] = avgError
          if (avgError > maxError) {
            maxError = avgError
            topCategory = name
          }
        }

        featureImportance = {
          cpu: Number(((categoryErrors['CPU Activity'] / maxError) * 100).toFixed(1)),
          memory: Number(((categoryErrors['Memory Usage'] / maxError) * 100).toFixed(1)),
          disk: Number(((categoryErrors['Disk Usage'] / maxError) * 100).toFixed(1)),
          network: Number(((categoryErrors['Network Traffic'] / maxError) * 100).toFixed(1)),
          top_cause: topCategory,
          cause_confidence: Number(Math.min(maxError * 10, 100).toFixed(1)),
        }
      } else if (totalImpact > 0) {
        // Proportional to stress contribution
        featureImportance = {
          cpu: Number(((cpuImpact / totalImpact) * 100).toFixed(1)),
          memory: Number(((memImpact / totalImpact) * 100).toFixed(1)),
          disk: Number(((diskImpact / totalImpact) * 100).toFixed(1)),
          network: Number(((netImpact / totalImpact) * 100).toFixed(1)),
        }
      } else {
        // Fallback: show actual usage as relative importance so the HUD feels "alive"
        const netRawVal = (netIn || 0) + (netOut || 0)
        const totalUsage = (forecastCpu || 1) + (forecastMem || 1) + (disk || 1) + netRawVal
        const safeTotal = totalUsage > 0 ? totalUsage : 4
        featureImportance = {
          cpu: Number((((forecastCpu || 1) / safeTotal) * 100).toFixed(1)),
          memory: Number((((forecastMem || 1) / safeTotal) * 100).toFixed(1)),
          disk: Number((((disk || 1) / safeTotal) * 100).toFixed(1)),
          network: Number(((netRawVal / safeTotal) * 100).toFixed(1)),
        }
      }

      const solutions = this.generateSolutions(
        latestMetrics,
        predictedHours,
        procStats,
        anomalyScore,
        featureImportance
      )
      // Confidence score is now calculated above

      // Update baseline profile (Self-Learning)
      // Only update if we have enough trust in the current model state (40% confidence or 48h data)
      if (isValidated && (confidenceScore > 40 || basedOnDays >= 2)) {
        this.updateProfile(device.id, now.getHours(), reconstructionError).catch(() => {})
      }

      // 5. Quality Classification
      let qualityLabel = 'POOR'
      let qualityMessage = ''

      if (confidenceScore > 70) {
        qualityLabel = 'EXCELLENT'
      } else if (confidenceScore > 45) {
        qualityLabel = 'GOOD'
      } else if (confidenceScore > 20) {
        qualityLabel = 'FAIR'
      }

      if (confidenceScore < 25 || basedOnDays < 3) {
        qualityMessage =
          'Learning Phase: Model is establishing baseline patterns. Trust will increase after 72 hours of stable data.'
      }

      // Consecutive Anomaly Logic
      if (anomalyScore > 0.85) {
        device.consecutive_anomalies = (device.consecutive_anomalies || 0) + 1
      } else {
        device.consecutive_anomalies = 0
      }

      const result = {
        predicted_hours: Number(predictedHours.toFixed(2)),
        predicted_days: Number((predictedHours / 24).toFixed(2)),
        predicted_date: predictedDate.toISOString(),
        predicted_users: predictedCapacity,
        status: this.calculateStatus(predictedHours, latestMetrics),
        quality_label: qualityLabel,
        quality_message: qualityMessage,
        anomaly_score: Number(anomalyScore.toFixed(2)),
        feature_importance: featureImportance,
        solutions: solutions.length > 0 ? solutions : undefined,
        based_on_data_days: basedOnDays,
        confidence_score: Number(confidenceScore.toFixed(1)),
        consecutive_anomalies: device.consecutive_anomalies,
        trigger_heavy_logging:
          device.consecutive_anomalies >= 3 || (!isValidated && reconstructionError > 0.5),
        total_rows: history.length,
        is_validated: isValidated,
        reconstruction_error: Number(Math.min(100, reconstructionError).toFixed(4)),
        sanity_predicted_hours: Number(sanityPredictedHours.toFixed(2)),
        data_start_date:
          history.length > 0
            ? (history[0].collected_at as any)?.toISO
              ? (history[0].collected_at as any).toISO()
              : history[0].collected_at
            : null,
        data_end_date:
          history.length > 0
            ? (history[history.length - 1].collected_at as any)?.toISO
              ? (history[history.length - 1].collected_at as any).toISO()
              : history[history.length - 1].collected_at
            : null,
      }

      // Trigger Heavy Logging if needed (One-shot per incident)
      if (result.trigger_heavy_logging) {
        // Trigger forensic data collection
        this.heavyLogging
          .trigger(device, {
            reconstruction_error: reconstructionError,
            anomaly_score: anomalyScore,
          })
          .catch((err) => logger.error(`HeavyLogging trigger background error: ${err.message}`))

        // Create/Trigger formal Incident via AlertEngine
        this.getOrCreateAiAlert(device)
          .then((alert) => {
            const triggerValue = Math.max(anomalyScore, reconstructionError)
            return this.alertEngine.triggerAlert(alert, triggerValue, device, 'AI')
          })
          .catch((err) =>
            logger.error(`AI Alert trigger failed for device ${device.id}: ${err.message}`)
          )
      } else if (
        anomalyScore < 0.1 &&
        reconstructionError < (mlConfig.validation?.threshold || 0.1)
      ) {
        // Auto-resolve if environment has stabilized
        this.resolveAiIncidents(
          device.id,
          'Auto-resolved: Environment stabilized (low anomaly score)'
        ).catch((err: any) =>
          logger.error(`Auto-resolve failed for device ${device.id}: ${err.message}`)
        )
      }

      // Persist to database
      device.latest_prediction = result
      device.last_predicted_at = DateTime.now()
      await device.save()

      // Save to prediction history
      try {
        await PredictionHistory.create({
          device_id: device.id,
          predicted_hours: result.predicted_hours,
          predicted_days: result.predicted_days,
          predicted_date: DateTime.fromISO(result.predicted_date),
          predicted_users: result.predicted_users,
          status: result.status,
          quality_label: result.quality_label,
          anomaly_score: result.anomaly_score,
          confidence_score: result.confidence_score,
          reconstruction_error: result.reconstruction_error,
          feature_importance: result.feature_importance,
          solutions: result.solutions,
        })
      } catch (err: any) {
        logger.error(`Failed to save prediction history for device ${device.id}: ${err.message}`)
      }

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

  private updateCacheOrder(cacheKey: string, model: tf.LayersModel) {
    // Re-insert to mark as most recently used (Map maintains insertion order)
    this.modelCache.delete(cacheKey)
    this.modelCache.set(cacheKey, model)
  }

  private manageCacheLimit() {
    if (this.modelCache.size > this.MAX_CACHED_DEVICES) {
      const oldestKey = this.modelCache.keys().next().value
      if (oldestKey !== undefined) {
        const model = this.modelCache.get(oldestKey)
        if (model) {
          try {
            model.dispose()
          } catch (e: any) {
            logger.error(`Error disposing model for device ${oldestKey}: ${e.message}`)
          }
        }
        this.modelCache.delete(oldestKey)
        // Extract numeric device ID from composite key (e.g. "21_crash" -> 21)
        const numericId = Number(oldestKey.split('_')[0])
        if (!isNaN(numericId)) this.scalerCache.delete(numericId)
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
    featureImportance: {
      cpu: number
      memory: number
      disk: number
      network: number
      top_cause?: string
      cause_confidence?: number
    }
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
      // Find the top contributing feature to the risk (only use numeric metrics)
      const numericImportance = {
        cpu: featureImportance.cpu,
        memory: featureImportance.memory,
        disk: featureImportance.disk,
        network: featureImportance.network,
      }
      const topFeature = Object.entries(numericImportance).sort((a, b) => b[1] - a[1])[0]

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

  /**
   * Resolves all open/acknowledged AI-related incidents for a device.
   */
  public async resolveAiIncidents(deviceId: number, notes: string) {
    try {
      const incidents = await Incident.query()
        .where('device_id', deviceId)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .where('source', 'AI')

      if (incidents.length > 0) {
        logger.info(
          `[MlPredictionService] Resolving ${incidents.length} AI incidents for device ${deviceId}`
        )

        await Incident.query()
          .whereIn(
            'id',
            incidents.map((i) => i.id)
          )
          .update({
            status: IncidentStatus.RESOLVED,
            resolved_at: DateTime.now(),
            notes: notes,
          })

        // Fetch the device to get userId
        const device = await Device.find(deviceId)
        if (!device) {
          logger.warn(`[MlPredictionService] Device ${deviceId} not found for incident resolution.`)
          return
        }

        // Refresh and broadcast global stats
        const stats = await this.incidentsService.getStats(device.user_id!)
        await this.broadcast.broadcast('dashboard.updated', { stats })

        // Broadcast a single incident.updated event for all resolved incidents
        await this.broadcast.broadcast('incident.updated', {
          incident_ids: incidents.map((i) => i.id),
          status: IncidentStatus.RESOLVED,
          device_id: deviceId,
          user_id: device.user_id,
          stats: stats,
        })
      }
    } catch (err: any) {
      logger.error(
        `[MlPredictionService] Error resolving AI incidents for device ${deviceId}: ${err.message}`
      )
    }
  }
}

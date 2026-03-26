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
import User from '#models/user'
import BroadcastService from '#services/broadcast_service'
import HeavyLoggingService from '#services/heavy_logging_service'
import IncidentsService from '#services/incidents_service'
import AlertEngineService from '#services/alert_engine_service'
import PredictionHistory from '#models/prediction_history'
import StorageService from '#services/storage_service'

import { MetricType } from '../../enums/metric_type.js'
import { IncidentStatus } from '../../enums/incident_status.js'
import { AlertOperator, AlertSeverity } from '../../enums/alert_enums.js'
import { DataScaler } from './data_scaler.js'
import { nodeFileSystem } from './node_fs_handler.js'
import {
  WINDOW_SIZE,
  FEATURE_COUNT,
  processMetrics,
  MlSpecs,
  MetricHistory,
  sanitizeMetric,
} from './ml_helpers.js'
import { modelCacheManager } from './model_cache_manager.js'
import { metricFetcher } from './metric_fetcher.js'
import { forecaster } from './time_series_forecaster.js'
import { FeatureEngineer } from './feature_engineer.js'
import { ConfidenceScorer } from './confidence_scorer.js'
import { AnomalyDetector } from './anomaly_detector.js'
import { LatestMetricsMap, ML_FEATURE_INDEX } from './ml_types.js'

import { mlConfig } from '../../../config/ml.js'

@inject()
export default class MlPredictionService {
  private onnxSessionCache: Map<string, ort.InferenceSession> = new Map()
  private readonly MAX_ONNX_SESSIONS = 50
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
    const updated = AnomalyDetector.updateProfile(profile, hour, error, 0.01, 5)
    await writeFile(await this.getProfilePath(deviceId), JSON.stringify(updated))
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

    modelCacheManager.clearDevice(deviceId)
    metricFetcher.clearDeviceCache(deviceId)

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
    return metricFetcher.getMetrics(deviceId, mlConfig.data.historyDays)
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

        const worker = new Worker(new URL('./training_worker.js', import.meta.url), {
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
              modelCacheManager.setScaler(deviceId, scaler)
            }
            metricFetcher.clearDeviceCache(deviceId)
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

      // 2. In-memory model cache (LRU + memory budget via ModelCacheManager)
      crashModel = modelCacheManager.getCrashModel(device.id)
      aeModel = modelCacheManager.getAEModel(device.id)
      scaler = modelCacheManager.getScaler(device.id)

      if (!crashModel || !aeModel || !scaler) {
        const cacheKey = device.id.toString()
        if (this.loadingPromises.has(cacheKey)) {
          await this.loadingPromises.get(cacheKey)
          crashModel = modelCacheManager.getCrashModel(device.id)
          aeModel = modelCacheManager.getAEModel(device.id)
          scaler = modelCacheManager.getScaler(device.id)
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

              modelCacheManager.setCrashModel(device.id, crashModel)
              modelCacheManager.setAEModel(device.id, aeModel)
              modelCacheManager.setScaler(device.id, scaler)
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
      const latestMap = latestMetrics as LatestMetricsMap
      const procStats = latestMetrics[MetricType.PROCESS_STATS] || {}

      const cpu = FeatureEngineer.extractCpu(latestMap)
      const memory = FeatureEngineer.extractMemory(latestMap)
      const disk = FeatureEngineer.extractDisk(latestMap)
      const { procCount } = FeatureEngineer.extractProcessStats(latestMap)
      const { netIn, netOut } = FeatureEngineer.extractNetwork(latestMap)

      const sortedHist = [...history].sort((a, b) => {
        const timeA =
          typeof a.collected_at === 'number'
            ? a.collected_at
            : a.collected_at.toMillis?.() || DateTime.fromISO(String(a.collected_at)).toMillis()
        const timeB =
          typeof b.collected_at === 'number'
            ? b.collected_at
            : b.collected_at.toMillis?.() || DateTime.fromISO(String(b.collected_at)).toMillis()
        return timeA - timeB
      })

      const forecasted = forecaster.forecastMetrics(history, { cpu, memory, netIn, netOut })
      const lags = forecaster.calculateLags(sortedHist, cpu, memory)
      const seqFeatures = FeatureEngineer.buildSequenceFeatures(
        latestMap,
        specs,
        forecasted,
        lags
      )

      const { forecastCpu, forecastMem } = forecasted

      // --- SEQUENCE PREPARATION FOR LSTM ---

      // Determine model's required window size dynamically to avoid shape mismatch
      const modelWindowSize = (crashModel as tf.LayersModel).inputs[0].shape[1] || WINDOW_SIZE

      // We need last modelWindowSize processed data points
      const processedHistory = processMetrics(history, specs)

      if (processedHistory.length < modelWindowSize) {
        const currentData = { ...seqFeatures }
        while (processedHistory.length < modelWindowSize) processedHistory.unshift(currentData)
      }

      const recentSequence = processedHistory
        .slice(-modelWindowSize)
        .map((d: any) => {
          const row = new Array(FEATURE_COUNT)
          row[ML_FEATURE_INDEX.CPU] = d.cpu
          row[ML_FEATURE_INDEX.MEMORY] = d.memory
          row[ML_FEATURE_INDEX.DISK] = d.disk
          row[ML_FEATURE_INDEX.PROCS] = d.procs
          row[ML_FEATURE_INDEX.MAX_CP] = d.maxCP
          row[ML_FEATURE_INDEX.MAX_MP] = d.maxMP
          row[ML_FEATURE_INDEX.NET_IN] = d.netIn
          row[ML_FEATURE_INDEX.NET_OUT] = d.netOut
          row[ML_FEATURE_INDEX.FORECAST_CPU] = d.forecastCpu
          row[ML_FEATURE_INDEX.FORECAST_MEM] = d.forecastMem
          row[ML_FEATURE_INDEX.FORECAST_NET_IN] = d.forecastNetIn
          row[ML_FEATURE_INDEX.FORECAST_NET_OUT] = d.forecastNetOut
          row[ML_FEATURE_INDEX.CPU_LAG1] = d.cpuLag1
          row[ML_FEATURE_INDEX.CPU_LAG2] = d.cpuLag2
          row[ML_FEATURE_INDEX.MEM_LAG1] = d.memLag1
          row[ML_FEATURE_INDEX.MEM_LAG2] = d.memLag2
          row[ML_FEATURE_INDEX.CPU_DIFF] = d.cpuDiff
          row[ML_FEATURE_INDEX.HOUR_SIN] = d.hourSin
          row[ML_FEATURE_INDEX.HOUR_COS] = d.hourCos
          row[ML_FEATURE_INDEX.DOW_SIN] = d.dayOfWeekSin || 0
          row[ML_FEATURE_INDEX.DOW_COS] = d.dayOfWeekCos || 0
          row[ML_FEATURE_INDEX.STORAGE] = specs.storage_total_gb
          row[ML_FEATURE_INDEX.CORES] = specs.cpu_cores
          row[ML_FEATURE_INDEX.RAM] = specs.ram_total_gb
          return row
        })

      const scaledSequence = scaler.transform(recentSequence)

      let predictedHours = 0
      let reconstructionError = 0

      tf.tidy(() => {
        const inputTensor = tf.tensor3d([scaledSequence])

        // 1. Prediction
        const prediction = (crashModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
        const predVal = prediction.dataSync()[0]
        // Reverse the log1p transform applied during training
        predictedHours = isNaN(predVal) ? mlConfig.longevity.baseLifeDays * 24 : Math.expm1(predVal)

        // 2. Autoencoder Validation (Input Validation)
        const decoded = (aeModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
        const originalArr = inputTensor.dataSync()
        const decodedArr = decoded.dataSync()

        const orig32 =
          originalArr instanceof Float32Array ? originalArr : new Float32Array(originalArr)
        const dec32 =
          decodedArr instanceof Float32Array ? decodedArr : new Float32Array(decodedArr)
        reconstructionError = AnomalyDetector.calculateReconstructionError(orig32, dec32)
        if (isNaN(reconstructionError)) reconstructionError = 0.5
        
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

      const baselineResult = AnomalyDetector.detectBaselineAnomaly(
        reconstructionError,
        profileData,
        now.getHours(),
        2.5
      )
      const isGlobalAnomaly = AnomalyDetector.detectGlobalAnomaly(reconstructionError)
      let isValidated = !(baselineResult.isBaselineAnomaly || isGlobalAnomaly)

      const ensembleConfidence = ConfidenceScorer.calculateConfidenceScore(
        basedOnDays,
        reconstructionError,
        isValidated,
        0
      )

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
      const neuralWeight = Math.max(0.3, Math.min(0.9, ensembleConfidence / 100))
      predictedHours = neuralWeight * neuralPrediction + (1 - neuralWeight) * statisticalPrediction

      // --- ONNX Layer: Anomaly Detection (High-Performance Baseline) ---
      let anomalyScore = 0
      try {
        const anomalyModelPath = path.join(this.storage.getModelsPath(), 'anomaly_model.onnx')
        if (await this.fileExists(anomalyModelPath)) {
          let session = this.onnxSessionCache.get(anomalyModelPath)
          if (!session) {
            // Evict oldest session if cache is full
            if (this.onnxSessionCache.size >= this.MAX_ONNX_SESSIONS) {
              const oldestKey = this.onnxSessionCache.keys().next().value
              this.onnxSessionCache.delete(oldestKey)
              logger.debug(`[MlPredictionService] Evicted ONNX session from cache: ${oldestKey}`)
            }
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

      // Safeguard against NaN or Missing ONNX model
      if (isNaN(anomalyScore) || anomalyScore === 0) {
        // Fallback: If reconstruction error is significant, derive a score from it
        // 0.15 threshold -> maps to ~0.2 score, 1.0 error -> maps to ~0.8 score (heuristic)
        if (reconstructionError > (mlConfig.validation?.threshold || 0.15)) {
          anomalyScore = Math.min(0.95, reconstructionError * 0.8)
        } else if (isNaN(anomalyScore)) {
          anomalyScore = 0
        }
      }

      const quality = ConfidenceScorer.assessQuality(
        basedOnDays,
        reconstructionError,
        isValidated,
        anomalyScore
      )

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
        let featureErrors!: Float32Array
        tf.tidy(() => {
          const inputTensor = tf.tensor3d([scaledSequence])
          const decoded = (aeModel as tf.LayersModel).predict(inputTensor) as tf.Tensor
          const originalArr = inputTensor.dataSync()
          const decodedArr = decoded.dataSync()
          const o32 =
            originalArr instanceof Float32Array ? originalArr : new Float32Array(originalArr)
          const d32 =
            decodedArr instanceof Float32Array ? decodedArr : new Float32Array(decodedArr)
          featureErrors = new Float32Array(
            AnomalyDetector.analyzeFeatureErrors(o32, d32, modelWindowSize, FEATURE_COUNT)
          )
        })

        const { categoryErrors, topCategory, maxError } =
          AnomalyDetector.analyzeCategoryAnomalies(featureErrors)
        const safeMax = maxError > 1e-8 ? maxError : 1

        featureImportance = {
          cpu: Number(((categoryErrors['CPU Activity']! / safeMax) * 100).toFixed(1)),
          memory: Number(((categoryErrors['Memory Usage']! / safeMax) * 100).toFixed(1)),
          disk: Number(((categoryErrors['Disk Usage']! / safeMax) * 100).toFixed(1)),
          network: Number(((categoryErrors['Network Traffic']! / safeMax) * 100).toFixed(1)),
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
      if (isValidated && (quality.confidenceScore > 40 || basedOnDays >= 2)) {
        this.updateProfile(device.id, now.getHours(), reconstructionError).catch(() => {})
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
        quality_label: quality.qualityLabel,
        quality_message: quality.qualityMessage,
        anomaly_score: Number(anomalyScore.toFixed(2)),
        feature_importance: featureImportance,
        solutions: solutions.length > 0 ? solutions : undefined,
        based_on_data_days: basedOnDays,
        confidence_score: quality.confidenceScore,
        consecutive_anomalies: device.consecutive_anomalies,
        trigger_heavy_logging:
          device.consecutive_anomalies >= 3 || (!isValidated && reconstructionError > 0.5),
        total_rows: history.length,
        is_validated: isValidated,
        reconstruction_error: Number(Math.min(100, reconstructionError).toFixed(4)),
        reasons: this.generateExplanation(
          {
            feature_importance: featureImportance,
            anomaly_score: anomalyScore,
            confidence_score: quality.confidenceScore,
          } as any,
          history
        ),
        forecast_anomaly_minutes: this.predictAnomalyForecast(history, latestMap),
        is_recurring: await this.checkRecurringIncident(device.id, featureImportance.top_cause),
        confidence_label: quality.qualityLabel,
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
          reasons: result.reasons,
          forecast_anomaly_minutes: result.forecast_anomaly_minutes,
          is_recurring: result.is_recurring,
          confidence_label: result.confidence_label,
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
    const solutions: { title: string; action: string; meta?: any }[] = []
    const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : 10
    const memory = latestMetrics.memory?.value ? Number(latestMetrics.memory.value) : 20
    const maxCpuProc = procStats.metadata?.max_cpu || 0
    const topCpuPid = procStats.metadata?.top_cpu_pid

    // 1. Threshold-based solutions
    if (cpu > mlConfig.solutions.cpuHigh) {
      if (maxCpuProc > mlConfig.solutions.maxCpuProcHigh) {
        solutions.push({
          title: `Kill process '${procStats.metadata?.top_cpu_name}' (${maxCpuProc}%)`,
          action: 'kill_process',
          meta: { pid: topCpuPid, name: procStats.metadata?.top_cpu_name },
        })
      } else {
        solutions.push({
          title: 'Optimize resource-intensive processes or upgrade CPU cores.',
          action: 'investigate',
        })
      }
    }
    if (memory > mlConfig.solutions.memHigh) {
      solutions.push({
        title: 'Identify memory leaks or increase physical RAM capacity.',
        action: 'scale_ram',
        meta: { recommended: 'Increase by 4GB' },
      })
    }

    // 2. Network-based solutions
    const netTraffic =
      (latestMetrics[MetricType.NETWORK_IN]?.value || 0) +
      (latestMetrics[MetricType.NETWORK_OUT]?.value || 0)
    const netTrafficMb = netTraffic / mlConfig.defaults.netDivisor
    if (netTrafficMb > mlConfig.longevity.criticalNetThreshold) {
      solutions.push({
        title: `Investigate high network traffic (${netTrafficMb.toFixed(2)} MB/s)`,
        action: 'investigate',
        meta: { type: 'network' },
      })
    }

    // 3. AI Anomaly-based solutions
    if (anomalyScore > 0.8) {
      const numericImportance = {
        cpu: featureImportance.cpu,
        memory: featureImportance.memory,
        disk: featureImportance.disk,
        network: featureImportance.network,
      }
      const topFeature = Object.entries(numericImportance).sort((a, b) => b[1] - a[1])[0]

      if (topFeature[1] > 40) {
        if (topFeature[0] === 'cpu') {
          solutions.push({
            title: 'Analyze CPU load irregularities via forensics',
            action: 'forensics',
            meta: { feature: 'cpu' },
          })
        } else if (topFeature[0] === 'memory') {
          solutions.push({
            title: 'Perform memory leak analysis',
            action: 'forensics',
            meta: { feature: 'memory' },
          })
        }
      }
    }

    // 4. Predictive warning
    if (predictedHours < mlConfig.status.warningHours && solutions.length === 0) {
      solutions.push({
        title: 'Perform proactive system health check',
        action: 'investigate',
      })
    }

    return solutions
  }

  /**
   * Generates natural language reasons for the current trust score.
   */
  private generateExplanation(result: any, history: any[]): string[] {
    const reasons: string[] = []

    if (result.feature_importance.cpu > 50) {
      reasons.push(`Significant CPU usage spike (+${result.feature_importance.cpu}%)`)
    }
    if (result.feature_importance.memory > 50) {
      reasons.push(`Critical memory pressure detected (+${result.feature_importance.memory}%)`)
    }
    if (result.anomaly_score > 0.8) {
      reasons.push('Extreme behavioral deviation from baseline')
    } else if (result.anomaly_score > 0.5) {
      reasons.push('Moderate pattern drift detected')
    }

    // Contextual checks
    if (history.length < 100) {
      reasons.push('Limited data available for high-confidence prediction')
    }

    if (result.confidence_score < 50) {
      reasons.push('Model still in learning phase (experimental)')
    }

    return reasons
  }

  /**
   * Forecasts when an anomaly is likely to happen in minutes.
   */
  private predictAnomalyForecast(history: any[], latestMetrics: any): number | null {
    if (history.length < 10) return null

    // Check if current metrics are already critical
    const cpu = latestMetrics.cpu?.value || 0
    const memory = latestMetrics.memory?.value || 0
    if (cpu > 90 || memory > 95) return 0

    // Simple linear projection of recent anomaly score trend
    const recentScores = history.slice(-5).map((h) => h.anomaly_score || 0)
    const avgScore = recentScores.reduce((a, b) => a + b, 0) / recentScores.length

    if (avgScore > 0.8) return 0 // Already happenning

    // If score is increasing, estimate when it hits 0.9
    const trend = recentScores[recentScores.length - 1] - recentScores[0]
    if (trend > 0) {
      const remaining = 0.9 - recentScores[recentScores.length - 1]
      const step = trend / recentScores.length
      const minutesRemaining = (remaining / step) * 5 // Assume 5m polling
      return Math.max(1, Math.round(minutesRemaining))
    }

    return null
  }

  /**
   * Checks if this type of incident is recurring (3x in the last 7 days).
   */
  private async checkRecurringIncident(deviceId: number, topCause?: string): Promise<boolean> {
    if (!topCause) return false

    const sevenDaysAgo = DateTime.now().minus({ days: 7 })
    const count = await PredictionHistory.query()
      .where('device_id', deviceId)
      .where('created_at', '>=', sevenDaysAgo.toSQL())
      .whereRaw("JSON_EXTRACT(feature_importance, '$.top_cause') = ?", [topCause])
      .count('* as total')

    return Number(count[0].$extras.total) >= 3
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

        const user = await User.find(device.user_id)
        if (!user) {
          logger.warn(`[MlPredictionService] User ${device.user_id} not found for device ${device.id}`)
          return
        }

        const stats = await this.incidentsService.getStats(user)
        await this.broadcast.emitToUser(device.user_id!, 'dashboard.updated', { stats })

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

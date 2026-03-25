/\*\*

- INTEGRATION GUIDE: Refactoring ml_prediction_service.ts
-
- This guide shows how to progressively refactor the main prediction service
- to use the new optimized modules. Follow these sections in order.
  \*/

// ============================================================================
// STEP 1: Update Imports
// ============================================================================

// OLD IMPORTS (keep these)
import { Worker } from 'node:worker_threads'
import path from 'node:path'
import { writeFile, readFile, unlink, access, rm } from 'node:fs/promises'
import _ as tf from '@tensorflow/tfjs'
import _ as ort from 'onnxruntime-node'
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
sanitizeMetric,
normalizeMetricValue,
} from './ml/ml_helpers.js'

// NEW IMPORTS - ADD THESE
import { metricFetcher } from './ml/metric_fetcher.js'
import { forecaster } from './ml/time_series_forecaster.js'
import { modelCacheManager } from './ml/model_cache_manager.js'
import { FeatureEngineer } from './ml/feature_engineer.js'
import { AnomalyDetector } from './ml/anomaly_detector.js'
import { ConfidenceScorer } from './ml/confidence_scorer.js'
import type {
LatestMetricsMap,
DeviceSpecs,
MetricHistory,
PredictionResult,
ForecastedValues,
} from './ml/ml_types.js'

import { mlConfig } from '../../config/ml.js'

// ============================================================================
// STEP 2: Update Class Constructor & Properties
// ============================================================================

@inject()
export default class MlPredictionService {
// REMOVE THESE - No longer needed with modelCacheManager
// private onnxSessionCache: Map<string, ort.InferenceSession> = new Map()
// private modelCache: Map<string, tf.LayersModel> = new Map()
// private scalerCache: Map<number, DataScaler> = new Map()
// private readonly MAX_CACHED_DEVICES = 20
// private activeTrainingWorkers = 0
// private readonly MAX_CONCURRENT_TRAININGS = 1
// private trainingQueue: (() => void)[] = []
// private loadingPromises: Map<string, Promise<any>> = new Map()

// KEEP ONLY onnxSessionCache (for ONNX models)
private onnxSessionCache: Map<string, ort.InferenceSession> = new Map()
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

// ============================================================================
// STEP 3: Replace getMetrics Method
// ============================================================================

// OLD METHOD - REPLACE THIS
// async getMetrics(deviceId: number): Promise<MetricHistory[]> {
// const historyDays = mlConfig.data.historyDays
// const thirtyDaysAgo = DateTime.now().minus({ days: historyDays }).toSQL()
// const metrics = await db.from('metrics').select(...).where(...)
// return metrics.map((row) => {...})
// }

// NEW METHOD - USE THIS
async getMetrics(deviceId: number): Promise<MetricHistory[]> {
// Delegates to metricFetcher with caching
return metricFetcher.getMetrics(deviceId, mlConfig.data.historyDays)
}

// ============================================================================
// STEP 4: Replace predictForDevice - Part A: Feature Extraction
// ============================================================================

// OLD CODE in predictForDevice:
// const cpu = latestMetrics.cpu?.value ? Number(latestMetrics.cpu.value) : mlConfig.defaults.cpu
// let memory = mlConfig.defaults.memory
// if (latestMetrics.memory) {
// memory = normalizeMetricValue(...)
// }
// const disk = ...
// const procStats = ...
// const procCount = ...
// etc

// NEW CODE - replace all that with:
private async extractAllFeatures(
latestMetrics: LatestMetricsMap,
specs: DeviceSpecs,
history: MetricHistory[]
): Promise<{
features: any
features_array: number[]
lags: any
forecasted: ForecastedValues
}> {
// Extract current values
const cpu = FeatureEngineer.extractCpu(latestMetrics)
const memory = FeatureEngineer.extractMemory(latestMetrics)
const disk = FeatureEngineer.extractDisk(latestMetrics)
const { procCount, maxCpuProc, maxMemProc } = FeatureEngineer.extractProcessStats(latestMetrics)
const { netIn, netOut } = FeatureEngineer.extractNetwork(latestMetrics)

    // Forecast metrics
    const forecasted = forecaster.forecastMetrics(history, {
      cpu,
      memory,
      netIn,
      netOut,
    })

    // Get lag values
    const lags = forecaster.calculateLags(history, cpu, memory)

    // Build complete feature vector
    const features = FeatureEngineer.buildSequenceFeatures(
      latestMetrics,
      specs,
      forecasted,
      lags
    )

    // Validate features
    const { isValid, issues } = FeatureEngineer.validateFeatures(features)
    if (!isValid) {
      logger.warn(`[MlPredictionService] Invalid features detected: ${issues.join(', ')}`)
    }

    // Convert to array for model
    const features_array = FeatureEngineer.featureToArray(features)

    return { features, features_array, lags, forecasted }

}

// ============================================================================
// STEP 5: Replace predictForDevice - Part B: Model Loading
// ============================================================================

// NEW METHOD - replaces all the cache checking logic
private async loadModels(deviceId: number): Promise<{
crashModel: tf.LayersModel | null
aeModel: tf.LayersModel | null
scaler: DataScaler | null
capData: any
}> {
// Check manager cache first
let crashModel = modelCacheManager.getCrashModel(deviceId)
let aeModel = modelCacheManager.getAEModel(deviceId)
let scaler = modelCacheManager.getScaler(deviceId)

    if (crashModel && aeModel && scaler) {
      // Cache hit - get cap data
      const capModelPath = await this.getCapacityModelPath(deviceId)
      const capData = (await this.fileExists(capModelPath))
        ? JSON.parse(await readFile(capModelPath, 'utf-8'))
        : null
      return { crashModel, aeModel, scaler, capData }
    }

    // Cache miss - load from disk
    const modelPath = await this.getModelPath(deviceId)
    const capModelPath = await this.getCapacityModelPath(deviceId)
    const aeModelPath = await this.getAutoencoderPath(deviceId)

    const modelJsonPath = path.join(modelPath, 'model.json')
    const aeJsonPath = path.join(aeModelPath, 'model.json')
    const scalerJsonPath = path.join(modelPath, 'scaler.json')

    // If models don't exist, trigger training
    if (!(await this.fileExists(modelJsonPath))) {
      logger.info(`[MlPredictionService] Models missing for device ${deviceId}, triggering training`)
      await this.trainForDevice(deviceId)
    }

    // Load all in parallel
    try {
      const [loadedCrashModel, loadedAe, scalerData, capData] = await Promise.all([
        tf.loadLayersModel(nodeFileSystem(modelPath)).catch(() => null),
        tf.loadLayersModel(nodeFileSystem(aeModelPath)).catch(() => null),
        this.fileExists(scalerJsonPath)
          ? readFile(scalerJsonPath, 'utf-8').then((d) => JSON.parse(d)).catch(() => null)
          : Promise.resolve(null),
        this.fileExists(capModelPath)
          ? readFile(capModelPath, 'utf-8').then((d) => JSON.parse(d)).catch(() => null)
          : Promise.resolve(null),
      ])

      if (loadedCrashModel) {
        modelCacheManager.setCrashModel(deviceId, loadedCrashModel)
        crashModel = loadedCrashModel
      }

      if (loadedAe) {
        modelCacheManager.setAEModel(deviceId, loadedAe)
        aeModel = loadedAe
      }

      if (scalerData) {
        scalar = DataScaler.fromJSON(scalerData)
        modelCacheManager.setScaler(deviceId, scaler)
      }

      return { crashModel, aeModel, scaler, capData }
    } catch (error: any) {
      logger.error(`[MlPredictionService] Failed to load models for device ${deviceId}: ${error.message}`)
      return { crashModel: null, aeModel: null, scaler: null, capData: null }
    }

}

// ============================================================================
// STEP 6: Replace predictForDevice - Part C: Prediction Logic
// ============================================================================

// NEW METHOD - replaces model inference section
private async runPrediction(
features_array: number[],
crashModel: tf.LayersModel,
aeModel: tf.LayersModel,
scaler: DataScaler,
modelWindowSize: number
): Promise<{
predictedHours: number
reconstructionError: number
isValidated: boolean
}> {
let predictedHours = 0
let reconstructionError = 0
let isValidated = true

    // Prepare sequence
    const scaledSequence = scaler.transform([features_array])

    tf.tidy(() => {
      const inputTensor = tf.tensor3d([scaledSequence])

      // Run crash prediction
      const prediction = crashModel.predict(inputTensor) as tf.Tensor
      predictedHours = Math.max(0, Math.expm1(prediction.dataSync()[0]))

      // Run autoencoder validation
      const decoded = aeModel.predict(inputTensor) as tf.Tensor
      const originalArr = inputTensor.dataSync()
      const decodedArr = decoded.dataSync()

      // Calculate reconstruction error
      reconstructionError = AnomalyDetector.calculateReconstructionError(originalArr, decodedArr)

      // Extreme error warning
      if (reconstructionError > 5.0) {
        logger.warn(`[MlPredictionService] Extreme reconstruction error: ${reconstructionError.toFixed(4)}`)
      }
    })

    return { predictedHours, reconstructionError, isValidated }

}

// ============================================================================
// STEP 7: Replace predictForDevice - Part D: Anomaly Detection
// ============================================================================

// NEW METHOD - replaces all anomaly detection logic
private async detectAnomalies(
reconstructionError: number,
features: any,
profileData: Record<number, number>,
basedOnDays: number
): Promise<{
anomalyScore: number
isValidated: boolean
detection: any
}> {
// Detect anomaly
const now = new Date()
const detection = AnomalyDetector.detectAnomaly({
reconstructionError,
anomalyScore: 0,
isValidated: true,
profileData,
expectedError: profileData[now.getHours()] ?? (mlConfig.validation?.threshold || 0.1),
isBaselineAnomaly: false,
isGlobalAnomaly: false,
})

    // Update profile
    const updatedProfile = AnomalyDetector.updateProfile(
      profileData,
      now.getHours(),
      reconstructionError,
      0.01
    )

    return {
      anomalyScore: detection.anomalyScore,
      isValidated: detection.isValid ?? true,
      detection,
    }

}

// ============================================================================
// STEP 8: Replace predictForDevice - Part E: Confidence Scoring
// ============================================================================

// NEW METHOD - replaces confidence calculation
private calculateQuality(
reconstructionError: number,
basedOnDays: number,
isValidated: boolean,
anomalyScore: number
): {
confidenceScore: number
qualityLabel: string
qualityMessage: string
} {
const assessment = ConfidenceScorer.assessQuality(
basedOnDays,
reconstructionError,
isValidated,
anomalyScore
)

    return {
      confidenceScore: assessment.confidenceScore,
      qualityLabel: assessment.qualityLabel,
      qualityMessage: assessment.qualityMessage,
    }

}

// ============================================================================
// STEP 9: Replace predictForDevice - Part F: Impact Analysis
// ============================================================================

// NEW METHOD - replaces impact calculation
private analyzeImpact(features: any): {
cpuImpact: number
memImpact: number
diskImpact: number
netImpact: number
totalImpact: number
} {
return FeatureEngineer.calculateImpactContribution(features)
}

// ============================================================================
// COMPLETE REFACTORED predictForDevice
// ============================================================================

async predictForDevice(device: Device, latestMetrics: LatestMetricsMap) {
if (!device.$preloaded.spec) await device.load('spec')

    const specs: DeviceSpecs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      storage_total_gb: Number(device.spec?.storage_total_gb) || 100,
    }

    try {
      // 1. Get metrics (with caching)
      const history = await this.getMetrics(device.id)
      if (history.length === 0) {
        return null
      }

      // 2. Extract all features
      const { features, features_array, lags, forecasted } = await this.extractAllFeatures(
        latestMetrics,
        specs,
        history
      )

      // 3. Load models from cache
      const { crashModel, aeModel, scaler, capData } = await this.loadModels(device.id)
      if (!crashModel || !aeModel || !scaler || !capData) {
        return null
      }

      // 4. Run prediction
      const modelWindowSize = (crashModel as tf.LayersModel).inputs[0].shape[1] || WINDOW_SIZE
      const { predictedHours, reconstructionError } = await this.runPrediction(
        features_array,
        crashModel,
        aeModel,
        scaler,
        modelWindowSize
      )

      // 5. Detect anomalies
      const profileData = await this.getProfile(device.id)
      const basedOnDays = await this.calculateDataDays(device.id)
      const { anomalyScore, isValidated, detection } = await this.detectAnomalies(
        reconstructionError,
        features,
        profileData,
        basedOnDays
      )

      // 6. Calculate confidence & quality
      const { confidenceScore, qualityLabel, qualityMessage } = this.calculateQuality(
        reconstructionError,
        basedOnDays,
        isValidated,
        anomalyScore
      )

      // 7. Analyze impact
      const { cpuImpact, memImpact, diskImpact, netImpact, totalImpact } = this.analyzeImpact(features)

      // 8. Calculate feature importance
      const featureImportance = this.calculateFeatureImportance(
        isValidated,
        anomalyScore,
        totalImpact,
        features,
        cpuImpact,
        memImpact,
        diskImpact,
        netImpact
      )

      // 9. Generate solutions
      const solutions = this.generateSolutions(
        latestMetrics,
        predictedHours,
        features,
        anomalyScore,
        featureImportance
      )

      // 10. Build result
      const predictedDate = new Date(Date.now() + predictedHours * 3600000)
      const result: PredictionResult = {
        predicted_hours: Number(predictedHours.toFixed(2)),
        predicted_days: Number((predictedHours / 24).toFixed(2)),
        predicted_date: predictedDate.toISOString(),
        predicted_users: Math.floor(capData.a * (Date.now() - capData.firstTs) ** 2 + capData.b * (Date.now() - capData.firstTs) + capData.c),
        status: this.calculateStatus(predictedHours, latestMetrics),
        quality_label: qualityLabel,
        quality_message: qualityMessage,
        anomaly_score: Number(anomalyScore.toFixed(2)),
        feature_importance: featureImportance,
        solutions: solutions.length > 0 ? solutions : undefined,
        based_on_data_days: basedOnDays,
        confidence_score: confidenceScore,
        consecutive_anomalies: device.consecutive_anomalies || 0,
        trigger_heavy_logging: device.consecutive_anomalies >= 3 || (!isValidated && reconstructionError > 0.5),
        total_rows: history.length,
        is_validated: isValidated,
        reconstruction_error: Number(Math.min(100, reconstructionError).toFixed(4)),
        sanity_predicted_hours: 0, // Calculate separately if needed
        data_start_date: history[0]?.collected_at?.toString() || null,
        data_end_date: history[history.length - 1]?.collected_at?.toString() || null,
      }

      // 11. Persist and return
      device.latest_prediction = result
      device.last_predicted_at = DateTime.now()
      await device.save()

      return result
    } catch (error: any) {
      logger.error(`[MlPredictionService] Prediction failed for device ${device.id}: ${error.message}`)
      return null
    }

}

// ============================================================================
// REMAINING METHODS (mostly unchanged)
// ============================================================================

// Keep these methods as they are:
// - trainForDevice()
// - deleteModels()
// - shouldRetrain()
// - etc.

private async calculateDataDays(deviceId: number): Promise<number> {
const thirtyDaysAgo = new Date(Date.now() - mlConfig.data.historyDays _ 24 _ 60 _ 60 _ 1000)
const result = await db
.from('metrics')
.where('device_id', deviceId)
.where('collected_at', '>=', thirtyDaysAgo)
.select(db.raw('DATEDIFF(MAX(collected_at), MIN(collected_at)) + 1 as diff_days'))
.first()

    return result?.diff_days ? Number(result.diff_days) : 0

}

private calculateFeatureImportance(
isValidated: boolean,
anomalyScore: number,
totalImpact: number,
features: any,
cpuImpact: number,
memImpact: number,
diskImpact: number,
netImpact: number
): any {
// Simplified version - expand as needed
return {
cpu: Math.round((cpuImpact / (totalImpact || 1)) _ 100),
memory: Math.round((memImpact / (totalImpact || 1)) _ 100),
disk: Math.round((diskImpact / (totalImpact || 1)) _ 100),
network: Math.round((netImpact / (totalImpact || 1)) _ 100),
}
}

private generateSolutions(
latestMetrics: LatestMetricsMap,
predictedHours: number,
features: any,
anomalyScore: number,
featureImportance: any
): any[] {
// Implementation depends on your solution generation logic
return []
}

private calculateStatus(
predictedHours: number,
latestMetrics: LatestMetricsMap
): 'critical' | 'warning' | 'normal' {
if (predictedHours < 24) return 'critical'
if (predictedHours < 7 \* 24) return 'warning'
return 'normal'
}

// Keep all file system methods unchanged
// private fileExists()
// private ensureModelsDir()
// private getModelPath()
// etc.
}

// ============================================================================
// MONITORING: Add these methods to monitor the new modules
// ============================================================================

export function getMLMetrics() {
return {
cache: {
metric_fetcher: metricFetcher.getCacheStats(),
model_cache: modelCacheManager.getStats(),
},
memory: {
total_models_memory_mb: modelCacheManager.getStats().totalEstimatedMemory,
},
}
}

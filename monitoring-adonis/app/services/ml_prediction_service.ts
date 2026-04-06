import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import path from 'node:path'
import Device from '#models/device'
import { MetricType } from '../enums/metric_type.js'
import * as tf from '@tensorflow/tfjs'
import * as ort from 'onnxruntime-node'
import { DataScaler } from './ml/data_scaler.js'
import { ConfidenceScorer } from './ml/confidence_scorer.js'
import { storageFileSystem } from './ml/storage_io_handler.js'
import { DoubleExponentialSmoothing } from './ml/double_exponential_smoothing.js'
import { WINDOW_SIZE, mlConfig, processMetrics, MlSpecs, MetricHistory } from './ml/ml_helpers.js'
import StorageService from './storage_service.js'
import { Piscina } from 'piscina'

import db from '@adonisjs/lucid/services/db'
import HeavyLoggingService from '#services/heavy_logging_service'
import Metric from '#models/metric'

@inject()
export default class MlPredictionService {
  private static anomalySession: ort.InferenceSession | null = null
  private static modelCache: Map<string, tf.LayersModel> = new Map()
  private static scalerCache: Map<string, DataScaler> = new Map()
  private static readonly MAX_CACHED_DEVICES = 20

  private static trainingLocks: Map<number, Promise<boolean>> = new Map()

  private static _piscina: Piscina | null = null
  private static get piscina(): Piscina {
    if (!this._piscina) {
      this._piscina = new Piscina({
        filename: app.makePath('app/services/ml/training_worker.js'),
        maxThreads: 1, // Restrict to a single thread to prevent CPU starvation and socket disconnects
        execArgv: app.inProduction
          ? []
          : [
              '--import',
              'data:text/javascript,import { register } from "node:module"; import { pathToFileURL } from "node:url"; register("ts-node-maintained/esm", pathToFileURL("./"));',
            ],
      })
    }
    return this._piscina
  }

  constructor(
    private storage: StorageService,
    private heavyLogging: HeavyLoggingService
  ) {}

  private async getModelPath(deviceId: number): Promise<string> {
    return path.join('models', deviceId.toString())
  }

  private async getCapModelPath(deviceId: number): Promise<string> {
    return path.join('models', deviceId.toString(), 'capacity_model.json')
  }

  private async getAutoencoderPath(deviceId: number): Promise<string> {
    return path.join('models', deviceId.toString(), 'autoencoder')
  }

  private async getProfilePath(deviceId: number): Promise<string> {
    return path.join('models', deviceId.toString(), 'profile.json')
  }

  private async getProfile(deviceId: number): Promise<Record<number, number>> {
    const profilePath = await this.getProfilePath(deviceId)
    return (await this.storage.readJson<Record<number, number>>(profilePath)) || {}
  }

  private async updateProfile(deviceId: number, hour: number, error: number) {
    const profile = await this.getProfile(deviceId)
    const currentAvg = profile[hour] ?? error
    profile[hour] = currentAvg * 0.99 + error * 0.01
    await this.storage.writeJson(await this.getProfilePath(deviceId), profile)
  }

  async deleteModels(deviceId: number) {
    const modelPath = await this.getModelPath(deviceId)
    await this.storage.deleteDir(modelPath)

    MlPredictionService.modelCache.delete(`${deviceId}_crash`)
    MlPredictionService.modelCache.delete(`${deviceId}_ae`)
    MlPredictionService.scalerCache.delete(deviceId.toString())
  }

  private async getMetrics(deviceId: number): Promise<MetricHistory[]> {
    const historyDays = mlConfig.data.historyDays
    const thirtyDaysAgo = DateTime.now().minus({ days: historyDays }).toSQL()

    const metrics = await Metric.query()
      .select('collected_at')
      .select('metric_type')
      .select('value')
      .select('metadata')
      .where('device_id', deviceId)
      .andWhere('collected_at', '>=', thirtyDaysAgo)
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
        MetricType.ACTIVE_USERS,
      ])
      .orderBy('collected_at', 'asc')

    return metrics.map((row) => ({
      collected_at: row.collected_at,
      metric_type: row.metric_type,
      value: row.value,
      metadata: row.metadata || {},
    }))
  }

  private shouldRetrain(device: Device, anomalyScore: number): boolean {
    if (!device.last_trained_at) return true

    const hoursSinceLastTrain = DateTime.now().diff(device.last_trained_at, 'hours').hours

    if (anomalyScore > 0.8) return hoursSinceLastTrain >= mlConfig.training.retrainIntervalHoursHigh
    if (anomalyScore > 0.5)
      return hoursSinceLastTrain >= mlConfig.training.retrainIntervalHoursMedium
    return hoursSinceLastTrain >= mlConfig.training.retrainIntervalHours
  }

  async trainForDevice(deviceId: number) {
    if (MlPredictionService.trainingLocks.has(deviceId)) {
      logger.info(
        `[MlPredictionService] Training already in progress for device ${deviceId}, skipping redundant request.`
      )
      return MlPredictionService.trainingLocks.get(deviceId)
    }

    if (MlPredictionService.trainingLocks.size >= 1) {
      logger.warn(
        `[MlPredictionService] System is currently training another device. Skipping training for device ${deviceId} to maintain global performance.`
      )
      return false
    }

    const trainingPromise = (async () => {
      try {
        const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()
        const specs: MlSpecs = {
          cpu_cores: Number(device.spec?.cpu_cores) || 4,
          ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
        }

        const rawMetricsAtMain = await this.getMetrics(deviceId)
        const serializableMetrics = rawMetricsAtMain.map((m) => ({
          ...m,
          collected_at: m.collected_at.toISO(),
        }))

        const modelPath = await this.getModelPath(deviceId)
        const capModelPath = await this.getCapModelPath(deviceId)

        const absoluteModelPath = this.storage.makePath(modelPath)
        const absoluteCapModelPath = this.storage.makePath(capModelPath)

        logger.info(
          `[MlPredictionService] Offloading training for device ${deviceId} to Piscina...`
        )

        const result = await MlPredictionService.piscina.run({
          deviceId,
          specs,
          rawMetrics: serializableMetrics,
          modelPath: absoluteModelPath,
          capacityModelPath: absoluteCapModelPath,
          throttleDelayMs: mlConfig.training.throttleDelayMs,
        })

        if (result.success) {
          logger.info(`[MlPredictionService] Pool worker completed training for device ${deviceId}`)

          if (result.scaler) {
            const scaler = DataScaler.fromJSON(result.scaler)
            MlPredictionService.scalerCache.set(deviceId.toString(), scaler)
          }

          device.last_trained_at = DateTime.now()
          await device.save()
          return true
        } else {
          logger.error(
            `[MlPredictionService] Pool worker training failed for device ${deviceId}: ${result.error}`
          )
          throw new Error(result.error)
        }
      } catch (err: any) {
        logger.error(`[MlPredictionService] Piscina Error for device ${deviceId}: ${err.message}`)
        throw err
      } finally {
        MlPredictionService.trainingLocks.delete(deviceId)
      }
    })()

    MlPredictionService.trainingLocks.set(deviceId, trainingPromise)
    return trainingPromise
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) await device.load('spec')
    const specs: MlSpecs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
    }

    const modelPath = await this.getModelPath(device.id)
    const capModelPath = await this.getCapModelPath(device.id)
    const aeModelPath = await this.getAutoencoderPath(device.id)

    let model: tf.LayersModel | null = null
    let aeModel: tf.LayersModel | null = null
    let scaler: DataScaler | null = null
    let capData: any
    let profileData: Record<number, number> = {}

    try {
      // 1. Parallel Fetching
      const [history, capFileContent, fetchedProfile] = await Promise.all([
        this.getMetrics(device.id),
        this.storage.readFile(capModelPath, 'utf-8').catch(() => null) as Promise<string | null>,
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
          if (!(await this.storage.exists(path.join(modelPath, 'model.json')))) {
            logger.info(
              `[MlPredictionService] Triggering background training for device ${device.id}...`
            )
            // Trigger training in background - DO NOT AWAIT
            this.trainForDevice(device.id).catch((err) => {
              logger.error(
                `[MlPredictionService] Background training failed for device ${device.id}: ${err.message}`
              )
            })

            // Return a placeholder prediction indicating training is in progress
            return {
              status: 'training',
              predicted_hours: 0,
              predicted_days: 0,
              predicted_date: DateTime.now().toISO(),
              predicted_users: 0,
              anomaly_score: 0,
              feature_importance: { cpu: 0, memory: 0, disk: 0, network: 0 },
              is_validated: true,
              reconstruction_error: 0,
              confidence_score: 0,
              total_rows: 0,
            } as any
          }

          // Reload from storage
          const [loadedModel, loadedAe, loadedScalerData, loadedCapData] = await Promise.all([
            tf.loadLayersModel(storageFileSystem(this.storage, modelPath)),
            tf.loadLayersModel(storageFileSystem(this.storage, aeModelPath)),
            this.storage.readJson<any>(path.join(modelPath, 'scaler.json')),
            this.storage.readJson<any>(capModelPath),
          ])

          model = loadedModel
          aeModel = loadedAe
          scaler = DataScaler.fromJSON(loadedScalerData)
          capData = loadedCapData

          // Update Cache
          MlPredictionService.modelCache.set(crashCacheKey, model)
          MlPredictionService.modelCache.set(aeCacheKey, aeModel)
          MlPredictionService.scalerCache.set(scalerCacheKey, scaler)
          this.manageCacheLimit()
        } catch (e) {
          logger.error(
            `[MlPredictionService] Failed to load/train models for device ${device.id}: ${e.message}`
          )
          return null
        }
      } else {
        // Cache Hit: Still need capData if not fetched
        if (capFileContent) {
          capData = JSON.parse(capFileContent)
        }
      }

      if (!model || !aeModel || !scaler || !capData) return null

      // Case-insensitive key lookup helper for latestMetrics
      const getMetric = (metrics: Record<string, any>, key: string) => {
        const lowerKey = key.toLowerCase()
        const foundKey = Object.keys(metrics).find((k) => k.toLowerCase() === lowerKey)
        return foundKey ? metrics[foundKey] : null
      }

      const now = new Date()
      const latestCpu = getMetric(latestMetrics, 'cpu')
      const cpu = latestCpu?.value ? Number(latestCpu.value) : mlConfig.defaults.cpu

      const latestMem = getMetric(latestMetrics, 'memory')
      const memory = latestMem?.value ? Number(latestMem.value) : mlConfig.defaults.memory
      const swap = latestMem?.metadata?.swap || mlConfig.defaults.swap

      let disk = mlConfig.defaults.disk
      let disk_io = mlConfig.defaults.diskIo
      const latestDisk = getMetric(latestMetrics, 'disk')
      if (latestDisk) {
        const diskVal = Object.values(latestDisk).reduce(
          (acc: number, curr: any) => acc + Number(curr.value || 0),
          0
        ) as number
        disk = diskVal
        disk_io =
          latestDisk.metadata?.io ||
          (latestDisk[0] && latestDisk[0].metadata?.io) ||
          mlConfig.defaults.diskIo
      }

      const procStats = getMetric(latestMetrics, 'process_stats') || {}
      const procCount = procStats.value ? Number(procStats.value) : mlConfig.defaults.procs
      const maxCpuProc = procStats.metadata?.max_cpu || mlConfig.defaults.maxCpuProc
      const maxMemProc = procStats.metadata?.max_mem || mlConfig.defaults.maxMemProc

      const netInMetric = getMetric(latestMetrics, 'network_in')
      const netIn = netInMetric?.value || mlConfig.defaults.networkIn

      const netOutMetric = getMetric(latestMetrics, 'network_out')
      const netOut = netOutMetric?.value || mlConfig.defaults.networkOut

      const activeUsersMetric = getMetric(latestMetrics, 'active_users')
      const activeUsers = activeUsersMetric?.value || mlConfig.defaults.activeUsers || 0

      // Forecast for input
      // We already have 'history' from the parallel Promise.all above
      const cpuHist = history
        .filter((m: any) => m.metric_type === MetricType.CPU)
        .map((m: any) => Number(m.value))

      let forecastCpu = cpu
      let forecastMem = memory
      let forecastNetIn = netIn
      let forecastNetOut = netOut
      let forecastActiveUsers = activeUsers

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
          .map((m: any) => Number(m.value))
        const netInTS = new DoubleExponentialSmoothing()
        netInTS.fit(netInHist)
        forecastNetIn = Math.max(0, netInTS.predict(mlConfig.smoothing.forecastSteps))

        const netOutHist = history
          .filter((m: any) => m.metric_type === MetricType.NETWORK_OUT)
          .map((m: any) => Number(m.value))
        const netOutTS = new DoubleExponentialSmoothing()
        netOutTS.fit(netOutHist)
        forecastNetOut = Math.max(0, netOutTS.predict(mlConfig.smoothing.forecastSteps))

        const activeUsersHist = history
          .filter((m: any) => m.metric_type === MetricType.ACTIVE_USERS)
          .map((m: any) => Number(m.value))
        if (activeUsersHist.length >= mlConfig.data.minHistoryForForecast) {
          const auTS = new DoubleExponentialSmoothing()
          auTS.fit(activeUsersHist)
          forecastActiveUsers = Math.max(0, auTS.predict(mlConfig.smoothing.forecastSteps))
        }
      }

      const hourRad = (2 * Math.PI * now.getHours()) / 24
      const dayRad = (2 * Math.PI * now.getDay()) / 7
      const hourSin = Math.sin(hourRad)
      const hourCos = Math.cos(hourRad)
      const dayOfWeekSin = Math.sin(dayRad)
      const dayOfWeekCos = Math.cos(dayRad)

      // Lag Features (from current session history)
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
      const cpuLag1 = sortedHist.length > 0 ? Number(sortedHist[sortedHist.length - 1].value) : cpu
      const cpuLag2 =
        sortedHist.length > 1 ? Number(sortedHist[sortedHist.length - 2].value) : cpuLag1
      const memHistData = sortedHist.filter((m) => m.metric_type === MetricType.MEMORY)
      const memLag1 =
        memHistData.length > 0 ? Number(memHistData[memHistData.length - 1].value) : memory
      const memLag2 =
        memHistData.length > 1 ? Number(memHistData[memHistData.length - 2].value) : memLag1

      const cpuDiff = cpu - forecastCpu

      // --- SEQUENCE PREPARATION FOR LSTM ---
      // We need last WINDOW_SIZE processed data points
      const processedHistory = processMetrics(history, specs)

      if (processedHistory.length < WINDOW_SIZE) {
        // Fallback to repeating current state if history is too short (rare)
        const currentData = {
          cpu,
          memory,
          disk,
          procs: procCount,
          max_cp: maxCpuProc,
          max_mp: maxMemProc,
          net_in: netIn,
          net_out: netOut,
          forecast_cpu: forecastCpu,
          forecast_mem: forecastMem,
          forecast_net_in: forecastNetIn,
          forecast_net_out: forecastNetOut,
          cpu_lag_1: cpuLag1,
          cpu_lag_2: cpuLag2,
          mem_lag_1: memLag1,
          mem_lag_2: memLag2,
          cpu_diff: cpuDiff,
          hour_sin: hourSin,
          hour_cos: hourCos,
          day_of_week_sin: dayOfWeekSin,
          day_of_week_cos: dayOfWeekCos,
          cpu_cores: specs.cpu_cores,
          ram_total_gb: specs.ram_total_gb,
          swap,
          disk_io,
          active_users: activeUsers,
          forecast_active_users: forecastActiveUsers,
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
          d.max_cp,
          d.max_mp,
          d.net_in,
          d.net_out,
          d.forecast_cpu,
          d.forecast_mem,
          d.forecast_net_in,
          d.forecast_net_out,
          d.cpu_lag_1,
          d.cpu_lag_2,
          d.mem_lag_1,
          d.mem_lag_2,
          d.cpu_diff,
          d.hour_sin,
          d.hour_cos,
          d.day_of_week_sin || 0,
          d.day_of_week_cos || 0,
          specs.cpu_cores,
          specs.ram_total_gb,
          d.swap || swap,
          d.disk_io || disk_io,
          d.active_users || activeUsers || 0,
          d.forecast_active_users || forecastActiveUsers || 0,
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
        for (const [i, element] of originalArr.entries()) {
          sumSqDiff += Math.pow(element - decodedArr[i], 2)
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
      const sanity_predicted_hours = safeBaseLife / Math.max(0.1, stress) / (penaltyMultiplier || 1)

      // --- 4. ENSEMBLE PREDICTION LOGIC ---
      // finalPrediction = 0.7 * neural + 0.3 * statistical
      const neuralPrediction = predictedHours
      const statisticalPrediction = sanity_predicted_hours
      predictedHours = 0.7 * neuralPrediction + 0.3 * statisticalPrediction

      let anomalyScore = 0
      try {
        const anomalyModelRelPath = path.join('models', 'anomaly_model.onnx')
        if (await this.storage.exists(anomalyModelRelPath)) {
          const absoluteAnomalyPath = this.storage.makePath(anomalyModelRelPath)
          if (!MlPredictionService.anomalySession) {
            MlPredictionService.anomalySession =
              await ort.InferenceSession.create(absoluteAnomalyPath)
          }
          const session = MlPredictionService.anomalySession
          const feeds: any = {}
          // Use current features (last point of the sequence) for single-point ONNX model
          const current_features = recentSequence[recentSequence.length - 1]
          const scaled_features = scaler.transform([current_features])[0]

          // ONNX model expects 21 features (excluding cores/ram specs)
          const onnx_input = new Float32Array(scaled_features.slice(0, 21))
          const inputTensor = new ort.Tensor('float32', onnx_input, [1, 21])
          feeds[session.inputNames[0]] = inputTensor
          const results = await session.run(feeds)
          const output = results[session.outputNames[0]]
          if (output?.data) {
            anomalyScore = Number(output.data[0])
          }
        }
      } catch {
        // Gracefully ignore if ONNX model is missing or fails
      }

      // Capacity Prediction (Polynomial Degree 2)
      let predictedCapacity = 0
      if (capData && capData.firstTs !== undefined) {
        const tomorrowMillis = Date.now() + 24 * 3600000
        const x = tomorrowMillis - capData.firstTs
        if (capData.a !== undefined) {
          predictedCapacity = Math.floor(capData.a * x * x + capData.b * x + capData.c)
        } else if (capData.slope !== undefined) {
          predictedCapacity = Math.floor(capData.slope * x + capData.intercept)
        }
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
      const confidenceScore = ConfidenceScorer.calculateConfidenceScore(
        basedOnDays,
        reconstructionError,
        isValidated,
        anomalyScore
      )

      // Consecutive Anomaly Logic
      if (anomalyScore > 0.85) {
        device.consecutive_anomalies = (device.consecutive_anomalies || 0) + 1
      } else {
        device.consecutive_anomalies = 0
      }

      const lastProcessed =
        processedHistory.length > 0 ? processedHistory[processedHistory.length - 1] : {}
      const expectedCapacity =
        lastProcessed?.expected_capacity !== undefined
          ? lastProcessed.expected_capacity
          : predictedCapacity
      const systemInsight = lastProcessed?.system_insight || 'Stable'

      const result = {
        predicted_hours: Number(predictedHours.toFixed(2)),
        predicted_days: Number((predictedHours / 24).toFixed(2)),
        predicted_date: predictedDate.toISOString(),
        predicted_users: expectedCapacity,
        expected_capacity: expectedCapacity,
        system_insight: systemInsight,
        status: this.calculateStatus(predictedHours, latestMetrics),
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
        reconstruction_error: Number(reconstructionError.toFixed(4)),
        sanity_predicted_hours: Number(sanity_predicted_hours.toFixed(2)),
        data_start_date:
          history.length > 0
            ? (history[0].collected_at as any).toISO
              ? (history[0].collected_at as any).toISO()
              : history[0].collected_at
            : null,
        data_end_date:
          history.length > 0
            ? (history[history.length - 1].collected_at as any).toISO
              ? (history[history.length - 1].collected_at as any).toISO()
              : history[history.length - 1].collected_at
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
      device.latest_prediction = result
      device.last_predicted_at = DateTime.now()
      device.prediction_status = result.status
      device.prediction_anomaly_score = result.anomaly_score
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

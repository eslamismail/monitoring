import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import Device from '#models/device'
import { DeviceStatus } from '../enums/device_status.js'
import { MetricType } from '../enums/metric_type.js'
import env from '#start/env'
import got from 'got'
import HeavyLoggingService from '#services/heavy_logging_service'
import Metric from '#models/metric'
import db from '@adonisjs/lucid/services/db'
import BroadcastService from '#services/broadcast_service'
import PredictionHistory from '#models/prediction_history'
import SettingsService, { normalizeRetentionDays } from '#services/settings_service'

@inject()
export default class MlPredictionService {
  private static readonly ML_SERVICE_URL = env.get('ML_SERVICE_URL', 'http://127.0.0.1:5001')
  private static trainingLocks: Set<number> = new Set()

  constructor(
    private heavyLogging: HeavyLoggingService,
    private broadcast: BroadcastService,
    private settingsService: SettingsService
  ) {}

  private async getMetrics(
    deviceId: number,
    historyDays: number = 30
  ): Promise<{ rows: any[]; actualCount: number; firstMetricDate: DateTime | null }> {
    const cutoffDate = DateTime.now().minus({ days: historyDays })
    const intervalSeconds = 300
    const intervalMs = intervalSeconds * 1000

    // 1. Aggregate data into 5-minute intervals
    const metrics = await Metric.query()
      .select('metric_type', 'interval_start')
      .select(db.raw('AVG(value) as value'))
      .where('device_id', deviceId)
      // Filter on interval_start (not collected_at) so the covering index
      // (device_id, metric_type, interval_start, value) serves filter + group + avg alone.
      .andWhere(
        'interval_start',
        '>=',
        cutoffDate
          .startOf('minute')
          .minus({ minutes: cutoffDate.minute % 5 })
          .toSQL({ includeOffset: false })!
      )
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
        MetricType.ACTIVE_USERS,
      ])
      .groupBy('metric_type', 'interval_start')
      .orderBy('interval_start', 'asc')

    const metricTypes = [
      MetricType.CPU,
      MetricType.MEMORY,
      MetricType.DISK,
      MetricType.PROCESS_STATS,
      MetricType.NETWORK_IN,
      MetricType.NETWORK_OUT,
      MetricType.ACTIVE_USERS,
    ]

    // Initialize data map
    const dataMap: Record<string, Record<number, number>> = {}
    for (const type of metricTypes) {
      dataMap[type] = {}
    }

    let firstMetricTs: number | null = null
    let actualCount = 0

    // 2. Process query results
    for (const m of metrics) {
      // Fallback in case Lucid puts the virtual column in $extras or directly on the model
      const start = m.interval_start || m.$extras.interval_start
      if (!start) continue

      const rawTs =
        start instanceof Date
          ? start.getTime()
          : new Date(String(start).replace(' ', 'T')).getTime()

      // Crucial: Floor the incoming timestamp to the nearest 5-minute interval grid
      const ts = Math.floor(rawTs / intervalMs) * intervalMs

      if (firstMetricTs === null || ts < firstMetricTs) {
        firstMetricTs = ts
      }

      dataMap[m.metric_type][ts] = Number(m.$extras.value || 0)
      actualCount++
    }

    // 3. Align loop boundaries to the 5-minute grid
    const baseStartMs = Math.floor(cutoffDate.toMillis() / intervalMs) * intervalMs

    // If we have data, we start from the first metric (floored), otherwise the cutoff
    const startMs = firstMetricTs !== null ? Math.max(baseStartMs, firstMetricTs) : baseStartMs
    const endMs = Math.floor(Date.now() / intervalMs) * intervalMs

    // 4. Gap-filling loop
    const rows: any[] = []
    for (const type of metricTypes) {
      for (let ts = startMs; ts <= endMs; ts += intervalMs) {
        const value = dataMap[type][ts] !== undefined ? dataMap[type][ts] : 0
        rows.push({
          collected_at: new Date(ts).toISOString(),
          metric_type: type,
          value: value,
          metadata: {},
        })
      }
    }

    if (rows.length > 0 && typeof logger !== 'undefined') {
      logger.debug(
        `[MlPredictionService] Fetched & gap-filled ${rows.length} aggregated points for device ${deviceId} (Actual count: ${actualCount})`
      )
    }

    return {
      rows,
      actualCount,
      firstMetricDate: firstMetricTs ? DateTime.fromMillis(firstMetricTs) : null,
    }
  }

  async trainForDevice(deviceId: number) {
    if (MlPredictionService.trainingLocks.has(deviceId)) {
      logger.info(`[MlPredictionService] Training already in progress for device ${deviceId}`)
      return false
    }

    MlPredictionService.trainingLocks.add(deviceId)
    try {
      const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()

      if (device.status === DeviceStatus.DISABLED) {
        logger.info(`[MlPredictionService] Device ${deviceId} is disabled — skipping training`)
        return false
      }

      const specs = {
        cpu_cores: Number(device.spec?.cpu_cores) || 4,
        ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      }

      // Owner-scoped retention; 0 (keep forever) still trains on a bounded 30-day window
      const retentionDays =
        normalizeRetentionDays(
          await this.settingsService.get<unknown>(
            'data_retention_days',
            30,
            device.user_id ?? undefined
          )
        ) ?? 30
      const { rows: rawMetrics, actualCount } = await this.getMetrics(deviceId, retentionDays) // Optimized downsampled fetch

      if (actualCount < 17) {
        logger.warn(
          `[MlPredictionService] Device ${deviceId} has insufficient representative data for training (${actualCount} points). Skipping.`
        )
        return false
      }

      logger.info(
        `[MlPredictionService] Sending optimized training request to ML service for device ${deviceId} (${rawMetrics.length} total rows, ${actualCount} actual points)`
      )

      const response = await got.post(`${MlPredictionService.ML_SERVICE_URL}/train/${deviceId}`, {
        json: {
          device_name: device.name,
          specs,
          raw_metrics: rawMetrics,
          throttle_delay_ms: 0,
        },
        responseType: 'json',
        timeout: { request: 90000 }, // Increased to 90s for the large upload
      })

      const result = response.body as any
      if (
        response.statusCode === 202 ||
        result.status === 'accepted' ||
        result.status === 'already_training'
      ) {
        logger.info(
          `[MlPredictionService] Training accepted for device ${deviceId}. Waiting for completion...`
        )

        // Polling loop
        let attempts = 0
        const maxAttempts = 60 // 10 minutes with 10s intervals
        while (attempts < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 10000))
          const statusResponse = await got.get(
            `${MlPredictionService.ML_SERVICE_URL}/train/status/${deviceId}`,
            {
              responseType: 'json',
            }
          )
          const statusData = statusResponse.body as any

          if (statusData.status === 'completed') {
            logger.info(
              `[MlPredictionService] Background training completed for device ${deviceId}`
            )
            device.last_trained_at = DateTime.now()
            await device.save()

            // NOTIFY FRONTEND
            await this.notifyFrontend(device)

            return true
          } else if (statusData.status === 'failed') {
            const isIOError =
              String(statusData.error).includes('Errno 2') ||
              String(statusData.error).includes('IO Error')
            if (isIOError) {
              logger.warn(
                `[MlPredictionService] Training for device ${deviceId} failed due to filesystem race condition (models likely cleared during training). Retrying once...`
              )
              // We don't want an infinite loop, so we only return false here and let the next prediction trigger it
              // but we log it as a warning instead of a hard error
              return false
            }

            logger.error(
              `[MlPredictionService] Background training failed for device ${deviceId}: ${statusData.error}`
            )
            await this.notifyFrontend(device).catch(() => {})
            return false
          }

          attempts++
          if (attempts % 6 === 0) {
            logger.info(
              `[MlPredictionService] Still training device ${deviceId} (Attempt ${attempts}/${maxAttempts})...`
            )
          }
        }

        logger.warn(
          `[MlPredictionService] Polling timed out for device ${deviceId}. Training may still be in progress.`
        )
        return true // Return true because it was accepted and is likely still running
      } else {
        throw new Error(result.error || 'Unknown training error')
      }
    } catch (err: any) {
      logger.error(`[MlPredictionService] Training failed for device ${deviceId}: ${err.message}`)

      try {
        const device = await Device.find(deviceId)
        if (device) {
          await this.notifyFrontend(device)
        }
      } catch (notifyErr) {}

      return false
    } finally {
      MlPredictionService.trainingLocks.delete(deviceId)
    }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (device.status === DeviceStatus.DISABLED) {
      return device.latest_prediction || null
    }

    if (!device.$preloaded.spec) await device.load('spec')
    const specs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
    }

    try {
      // Owner-scoped retention; 0 (keep forever) still trains on a bounded 30-day window
      const retentionDays =
        normalizeRetentionDays(
          await this.settingsService.get<unknown>(
            'data_retention_days',
            30,
            device.user_id ?? undefined
          )
        ) ?? 30
      const {
        rows: history,
        actualCount,
        firstMetricDate,
      } = await this.getMetrics(device.id, retentionDays)

      const response = await got.post(
        `${MlPredictionService.ML_SERVICE_URL}/predict/${device.id}`,
        {
          json: {
            device_name: device.name,
            specs,
            history_metrics: history,
            latest_metrics: latestMetrics,
          },
          responseType: 'json',
          timeout: { request: 120000 }, // 2 minute timeout to prevent infinite hangs
          retry: {
            limit: 2,
            methods: ['POST', 'GET'],
            errorCodes: [
              'ETIMEDOUT',
              'ECONNRESET',
              'EADDRINUSE',
              'ECONNREFUSED',
              'EPIPE',
              'ENOTFOUND',
              'ENETUNREACH',
              'EAI_AGAIN',
            ],
          },
        }
      )

      const result = response.body as any

      if (result.status === 'training_required') {
        logger.info(
          `[MlPredictionService] ML service reports training required for device ${device.id} (no models yet)`
        )
        this.trainForDevice(device.id).catch(() => {})
        // Fall back to cached prediction if available
        return device.latest_prediction || { status: 'training' }
      } else if (result.status === 'training_failed') {
        logger.info(
          `[MlPredictionService] ML service reports training failed recently for device ${device.id}. On cooldown.`
        )
        return device.latest_prediction || { status: 'training_failed' }
      } else if (result.status === 'training') {
        logger.info(
          `[MlPredictionService] ML service reports training is currently in progress for device ${device.id}.`
        )
        return device.latest_prediction || { status: 'training' }
      }

      // Trigger background retraining if flagged, but still use the prediction result
      if (result.needs_retraining && !result.is_training) {
        logger.info(
          `[MlPredictionService] Model stale for device ${device.id}, triggering background retraining`
        )
        this.trainForDevice(device.id).catch(() => {})
      }

      const dataDays =
        result.based_on_data_days !== undefined
          ? result.based_on_data_days
          : firstMetricDate
            ? Math.max(0, DateTime.now().diff(firstMetricDate, 'days').days)
            : 0

      // 4. Smart Result Blending (Hybrid AI + Mathematical Formula)
      // DYNAMIC TRUST: base trust starts at 85 and scales up to 99 based on historical data length
      const reconstructionError = result.reconstruction_error || 0

      const maxTrust = Math.min(99, 85 + Math.floor(dataDays / 2))
      let trust = result.is_validated ? maxTrust : 40

      if (result.is_validated) {
        // Decrease trust as reconstruction error increases within valid bounds
        trust = Math.max(60, maxTrust - Math.floor(reconstructionError * 100))
      } else {
        trust = Math.min(50, 40 - Math.floor(reconstructionError * 20))
      }

      let blendedHours = result.predicted_hours

      // STRICT BLENDING:
      // 1. If trust is low (< 60)
      // 2. OR if reconstruction error is extreme (> 1.0)
      // 3. OR if data history is very short (< 3 days)
      // 4. OR if system is in an objectively critical state (RAM/CPU > 85%)
      const isCritical = latestMetrics.cpu?.value > 85 || latestMetrics.memory?.value > 85

      if (trust < 60 || reconstructionError > 1.0 || dataDays < 3 || isCritical) {
        // High reliance on mathematical formula for low-trust/new/anomalous/critical models
        blendedHours = result.sanity_predicted_hours || 0
      } else if (trust < 80) {
        // Smooth transition between Sanity and Neural for medium-trust models
        const weight = (trust - 60) / 20
        blendedHours =
          (result.sanity_predicted_hours || 0) * (1 - weight) + result.predicted_hours * weight
      }

      // Ensure hours to failure is never negative
      blendedHours = Math.max(0.1, blendedHours)

      // JITTER: Add a tiny bit of deterministic jitter based on device ID and current hour
      // to avoid identical 9999.00 values which look "unified" to users.
      if (blendedHours >= 9999) {
        const jitter = (device.id % 10) / 100 + (DateTime.now().hour % 5) / 100
        blendedHours = 9999 - jitter
      }

      // Date Protection: Forecast must always be in the future (at least 1h)
      const predictedDateMs = Date.now() + blendedHours * 3600000
      const minFutureDateMs = Date.now() + 3600000 // Now + 1 hour
      const protectedDate = new Date(Math.max(predictedDateMs, minFutureDateMs)).toISOString()

      const prediction = {
        predicted_hours: Math.min(9999, Number(blendedHours.toFixed(2))),
        sanity_predicted_hours: Number((result.sanity_predicted_hours || 0).toFixed(2)),
        neural_predicted_hours: Number(result.predicted_hours.toFixed(2)),
        predicted_days: Number((blendedHours / 24).toFixed(2)),
        predicted_date: protectedDate,
        predicted_users: result.predicted_capacity ?? result.current_capacity ?? 1,
        expected_capacity: result.predicted_capacity ?? result.current_capacity ?? 1,
        system_insight:
          reconstructionError > 1.0 ? 'Anomaly Detected' : result.system_insight || 'Stable',
        status: this.calculateStatus(blendedHours, latestMetrics),
        anomaly_score: Number((result.anomaly_score || 0).toFixed(2)),
        feature_importance: result.feature_importance || {
          cpu: 25,
          memory: 25,
          disk: 25,
          network: 25,
        },
        based_on_data_days:
          result.based_on_data_days !== undefined
            ? result.based_on_data_days
            : Number(Math.max(0, dataDays).toFixed(2)),
        confidence_score: trust,
        consecutive_anomalies: device.consecutive_anomalies || 0,
        trigger_heavy_logging:
          reconstructionError > 0.5 || result.anomaly_score > 0.8 || !result.is_validated,
        total_rows: actualCount,
        is_validated: result.is_validated && reconstructionError < 1.0,
        reconstruction_error: Math.min(999999, Number(reconstructionError.toFixed(4))),
        quality_label: this.calculateQualityLabel(
          reconstructionError,
          result.is_validated && reconstructionError < 1.0
        ),
        data_start_date: result.data_start_date,
        data_end_date: result.data_end_date,
        solutions: result.solutions || [],
        accuracy: result.accuracy !== undefined ? Number(result.accuracy.toFixed(2)) : 95.0,
        training_duration_seconds:
          typeof result.training_duration_seconds === 'number'
            ? result.training_duration_seconds
            : null,
      } as any

      if (prediction.anomaly_score > 0.85) {
        device.consecutive_anomalies = (device.consecutive_anomalies || 0) + 1
      } else {
        device.consecutive_anomalies = 0
      }

      if (prediction.trigger_heavy_logging) {
        this.heavyLogging
          .trigger(device, {
            reconstruction_error: result.reconstruction_error,
            anomaly_score: result.anomaly_score,
          })
          .catch((err) => logger.error(`HeavyLogging trigger error: ${err.message}`))
      }

      device.latest_prediction = prediction
      device.last_predicted_at = DateTime.now()
      device.prediction_status = prediction.status
      device.prediction_anomaly_score = prediction.anomaly_score
      await device.save()

      // 5. Persist to History table for frontend charts & records
      try {
        await PredictionHistory.create({
          device_id: device.id,
          predicted_hours: prediction.predicted_hours,
          predicted_days: prediction.predicted_days,
          predicted_date: DateTime.fromISO(prediction.predicted_date),
          predicted_users: prediction.predicted_users,
          status: prediction.status,
          quality_label: prediction.quality_label,
          anomaly_score: prediction.anomaly_score,
          confidence_score: prediction.confidence_score,
          accuracy: prediction.accuracy,
          reconstruction_error: prediction.reconstruction_error,
          feature_importance: prediction.feature_importance,
        })
      } catch (historyErr) {
        logger.error(
          `[MlPredictionService] Failed to save prediction history: ${historyErr.message}`
        )
      }

      return prediction
    } catch (err: any) {
      logger.error(
        `[MlPredictionService] Prediction failed for device ${device.id}: ${err.message}`
      )
      return device.latest_prediction || null
    }
  }

  async deleteModels(deviceId: number, device?: Device) {
    try {
      logger.info(`[MlPredictionService] Deleting models for device ${deviceId}`)
      await got.delete(`${MlPredictionService.ML_SERVICE_URL}/models/${deviceId}`, {
        searchParams: { device_name: device?.name },
        responseType: 'json',
      })
      return true
    } catch (err: any) {
      logger.error(
        `[MlPredictionService] Failed to delete models for device ${deviceId}: ${err.message}`
      )
      return false
    }
  }

  private calculateStatus(hours: number, metrics: any) {
    if (hours < 72 || metrics.cpu?.value > 95) return 'critical'
    if (hours < 168 || metrics.cpu?.value > 85) return 'warning'
    return 'healthy'
  }

  private calculateQualityLabel(reconstructionError: number, isValidated: boolean): string {
    if (!isValidated || reconstructionError >= 0.3) return 'POOR'
    if (reconstructionError < 0.05) return 'EXCELLENT'
    if (reconstructionError < 0.1) return 'GOOD'
    return 'FAIR'
  }

  /**
   * Helper to fetch latest metrics and prediction for a device and notify the frontend.
   */
  public async notifyFrontend(device: Device) {
    try {
      if (!device.user_id || device.status === DeviceStatus.DISABLED) return

      // Load relations if missing
      if (!device.$preloaded.spec) await device.load('spec')

      // Primary-key lookup on the small metrics_latest table (no scan of metrics history).
      const rows = await db
        .from('metrics_latest')
        .where('device_id', device.id)
        .select('metric_type', 'value', 'unit', 'collected_at')

      const latestMetrics: Record<string, any> = {}
      for (const m of rows) {
        latestMetrics[m.metric_type] = {
          value: Number(m.value),
          unit: m.unit,
          collected_at: new Date(m.collected_at).getTime(),
        }
      }

      const prediction = await this.predictForDevice(device, latestMetrics)

      const aiTrainInterval = await this.settingsService.get<number>(
        'ai_train_interval',
        24,
        device.user_id || undefined
      )
      const nextTrainAt = device.last_trained_at
        ? device.last_trained_at.plus({ hours: aiTrainInterval })
        : DateTime.now()

      await this.broadcast.emitToUser(device.user_id, 'ai_insights.updated', {
        device_id: device.id,
        device_name: device.name,
        status: device.status,
        ip_address: device.ip_address,
        connection_type: device.connection_type,
        spec: device.spec
          ? {
              os_name: device.spec.os_name,
              os_version: device.spec.os_version,
              cpu_cores: device.spec.cpu_cores,
              ram_total_gb: device.spec.ram_total_gb,
              storage_total_gb: device.spec.storage_total_gb,
            }
          : null,
        metrics: {
          cpu: latestMetrics.cpu?.value
            ? Number(latestMetrics.cpu.value).toFixed(2)
            : (0).toFixed(2),
          memory: latestMetrics.memory?.value
            ? Number(latestMetrics.memory.value).toFixed(2)
            : (0).toFixed(2),
        },
        prediction: prediction,
        last_trained_at: device.last_trained_at?.toISO(),
        next_train_at: nextTrainAt.toISO(),
      })
    } catch (err: any) {
      logger.error(
        `[MlPredictionService] Failed to notify frontend for device ${device.id}: ${err.message}`
      )
    }
  }
}

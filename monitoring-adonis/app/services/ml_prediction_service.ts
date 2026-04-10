import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import Device from '#models/device'
import { MetricType } from '../enums/metric_type.js'
import env from '#start/env'
import got from 'got'
import HeavyLoggingService from '#services/heavy_logging_service'
import Metric from '#models/metric'

@inject()
export default class MlPredictionService {
  private static readonly ML_SERVICE_URL = env.get('ML_SERVICE_URL', 'http://127.0.0.1:5001')
  private static trainingLocks: Set<number> = new Set()

  constructor(private heavyLogging: HeavyLoggingService) {}

  private async getMetrics(deviceId: number, historyDays: number = 30): Promise<any[]> {
    const cutoff = DateTime.now().minus({ days: historyDays }).toSQL()
    const fourHoursAgo = DateTime.now().minus({ hours: 4 }).toSQL()
    const twentyFourHoursAgo = DateTime.now().minus({ hours: 24 }).toSQL()

    // Optimized Query with Downsampling for training/large history
    // 1. All data for last 4 hours (high resolution)
    // 2. 15-min samples for last 24 hours
    // 3. 1-hour samples for everything older than 24h
    const metrics = await Metric.query()
      .select('collected_at', 'metric_type', 'value', 'metadata')
      .where('device_id', deviceId)
      .andWhere('collected_at', '>=', cutoff!)
      .whereIn('metric_type', [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.DISK,
        MetricType.PROCESS_STATS,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
        MetricType.ACTIVE_USERS,
      ])
      .andWhere((q) => {
        q.where('collected_at', '>=', fourHoursAgo!) // 1-minute resolution (last 4h)
          .orWhere((q2) => {
            q2.where('collected_at', '>=', twentyFourHoursAgo!).andWhereRaw('MINUTE(collected_at) % 15 = 0') // 15-minute resolution (last 24h)
          })
          .orWhereRaw('MINUTE(collected_at) = 0') // 1-hour resolution (historical)
      })
      .orderBy('collected_at', 'asc')

    return metrics.map((row) => ({
      collected_at: row.collected_at.toISO ? row.collected_at.toISO() : row.collected_at,
      metric_type: row.metric_type,
      value: row.value,
      metadata: row.metadata || {},
    }))
  }

  async trainForDevice(deviceId: number) {
    if (MlPredictionService.trainingLocks.has(deviceId)) {
      logger.info(`[MlPredictionService] Training already in progress for device ${deviceId}`)
      return false
    }

    MlPredictionService.trainingLocks.add(deviceId)
    try {
      const device = await Device.query().where('id', deviceId).preload('spec').firstOrFail()
      const specs = {
        cpu_cores: Number(device.spec?.cpu_cores) || 4,
        ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      }

      const rawMetrics = await this.getMetrics(deviceId, 30) // Optimized downsampled fetch

      if (rawMetrics.length < 17) {
        logger.warn(
          `[MlPredictionService] Device ${deviceId} has insufficient representative data for training (${rawMetrics.length} points). Skipping.`
        )
        return false
      }

      logger.info(
        `[MlPredictionService] Sending optimized training request to ML service for device ${deviceId} (${rawMetrics.length} representative points)`
      )

      const response = await got.post(`${MlPredictionService.ML_SERVICE_URL}/train/${deviceId}`, {
        json: {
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
            return true
          } else if (statusData.status === 'failed') {
            logger.error(
              `[MlPredictionService] Background training failed for device ${deviceId}: ${statusData.error}`
            )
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
      return false
    } finally {
      MlPredictionService.trainingLocks.delete(deviceId)
    }
  }

  async predictForDevice(device: Device, latestMetrics: Record<string, any>) {
    if (!device.$preloaded.spec) await device.load('spec')
    const specs = {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
    }

    try {
      const history = await this.getMetrics(device.id, 14) // Reduced to 14 days for prediction

      const response = await got.post(
        `${MlPredictionService.ML_SERVICE_URL}/predict/${device.id}`,
        {
          json: {
            specs,
            history_metrics: history,
            latest_metrics: latestMetrics,
          },
          responseType: 'json',
          timeout: undefined, // Wait indefinitely for prediction result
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
          `[MlPredictionService] ML service reports training required for device ${device.id}`
        )
        this.trainForDevice(device.id).catch(() => {})
        return { status: 'training' }
      }

      if (result.status === 'training_in_progress') {
        logger.info(
          `[MlPredictionService] ML service reports training in progress for device ${device.id}`
        )
        return { status: 'training' }
      }

      const prediction = {
        predicted_hours: Number(result.predicted_hours.toFixed(2)),
        sanity_predicted_hours: Number((result.sanity_predicted_hours || 0).toFixed(2)),
        predicted_days: Number((result.predicted_hours / 24).toFixed(2)),
        predicted_date: new Date(Date.now() + result.predicted_hours * 3600000).toISOString(),
        predicted_users: result.predicted_capacity,
        expected_capacity: result.predicted_capacity,
        system_insight: 'Stable',
        status: this.calculateStatus(result.predicted_hours, latestMetrics),
        anomaly_score: Number(result.anomaly_score.toFixed(2)),
        feature_importance: result.feature_importance || {
          cpu: 25,
          memory: 25,
          disk: 25,
          network: 25,
        },
        based_on_data_days: result.based_on_data_days !== undefined
          ? result.based_on_data_days
          : Number(Math.max(0, DateTime.now().diff(device.created_at, 'days').days).toFixed(2)),
        confidence_score: result.is_validated ? 85 : 40,
        consecutive_anomalies: device.consecutive_anomalies || 0,
        trigger_heavy_logging: result.anomaly_score > 0.8 || !result.is_validated,
        total_rows: history.length,
        is_validated: result.is_validated,
        reconstruction_error: Number(result.reconstruction_error.toFixed(4)),
      }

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

      return prediction
    } catch (err: any) {
      logger.error(
        `[MlPredictionService] Prediction failed for device ${device.id}: ${err.message}`
      )
      return null
    }
  }

  async deleteModels(deviceId: number) {
    try {
      logger.info(`[MlPredictionService] Deleting models for device ${deviceId}`)
      await got.delete(`${MlPredictionService.ML_SERVICE_URL}/models/${deviceId}`, {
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
}

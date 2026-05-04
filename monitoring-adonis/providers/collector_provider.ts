import type { ApplicationService } from '@adonisjs/core/types'
import { DateTime } from 'luxon'
import cron from 'node-cron'

// Static Imports
import Setting from '#models/setting'
import Device from '#models/device'
import DeviceActiveUser from '#models/device_active_user'
import MetricCollectorService from '#services/metric_collector_service'
import MlPredictionService from '#services/ml_prediction_service'

/**
 * Provider to handle background tasks using node-cron.
 *
 * Orchestrates:
 * 1. Metric Collection: High-frequency polling of external devices.
 * 2. Background Prediction: Periodic AI forecasting for active devices.
 * 3. AI Training Cycle: Triggering model retraining based on stale data.
 */
export default class CollectorProvider {
  constructor(protected app: ApplicationService) {}

  // Prevents concurrent execution of long-running tasks
  private isAiTraining = false
  private isCollecting = false
  private isPredicting = false

  // Settings cache to reduce database load
  private cachedAiTrainInterval = 60
  private lastSettingsFetch = 0

  private sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  /**
   * Called when the application is ready.
   * Ensures scheduler only runs in the 'web' environment (not migrations/seeds).
   */
  async ready() {
    if (this.app.getEnvironment() === 'web') {
      await this.initScheduler()
    }
  }

  /**
   * Registers all cron jobs and initializes service dependencies.
   */
  private async initScheduler() {
    const logger = await this.app.container.make('logger')
    const collector = await this.app.container.make(MetricCollectorService)
    const mlService = await this.app.container.make(MlPredictionService)

    logger.info('[CollectorProvider] Initializing Professional Task Scheduler (node-cron)...')

    /**
     * JOB 1: Metric Collection
     * Frequency: Every 10 seconds.
     * Polls all devices for CPU, Memory, Disk, etc.
     */
    cron.schedule('*/10 * * * * *', async () => {
      if (this.isCollecting) return
      this.isCollecting = true

      try {
        await collector.collectAll()
      } catch (error: any) {
        logger.error(`[CollectorProvider] Metrics Collection error: ${error.message}`)
      } finally {
        this.isCollecting = false
      }
    })

    /**
     * JOB 2: Background Prediction
     * Frequency: Every 15 minutes.
     * Ensures all active devices have fresh AI insights even if no one is viewing them.
     */
    cron.schedule('*/15 * * * *', async () => {
      if (this.isPredicting) return
      this.isPredicting = true

      try {
        const devices = await Device.query()
        logger.info(`[CollectorProvider] Found ${devices.length} devices for prediction.`)
        for (const device of devices) {
          // notifyFrontend handles prediction calculation + WebSocket broadcast
          await mlService.notifyFrontend(device)
        }
      } catch (error: any) {
        logger.error(`[CollectorProvider] Background Prediction error: ${error.message}`)
      } finally {
        this.isPredicting = false
      }
    })

    /**
     * JOB 3: AI Training Check
     * Frequency: Every minute.
     * Identifies devices that need model retraining based on the system interval.
     */
    cron.schedule('* * * * *', async () => {
      if (this.isAiTraining) return
      this.isAiTraining = true
      await this.runAiTrainingCycle(logger, mlService)
    })

    /**
     * JOB 4: Active Connections Cleanup
     * Frequency: Every hour.
     * Deletes connections that haven't been active for more than 24 hours.
     */
    cron.schedule('0 * * * *', async () => {
      try {
        const threshold = DateTime.now().minus({ hours: 24 }).toSQL()
        const result = await DeviceActiveUser.query()
          .where('last_access', '<', threshold!)
          .delete()

        // In Lucid, delete returns [affectedRowsCount]
        const count = Array.isArray(result) ? result[0] : result
        if (count > 0) {
          logger.info(`[CollectorProvider] Cleaned up ${count} stale active connections.`)
        }
      } catch (error: any) {
        logger.error(`[CollectorProvider] Connections Cleanup error: ${error.message}`)
      }
    })

    logger.info(
      '[CollectorProvider] Scheduler active: Metrics (10s), AI Prediction (15m), AI Training (60s), Connections Cleanup (1h).'
    )
  }

  /**
   * Fetches the AI training interval from settings with 1-minute caching.
   */
  private async getAiTrainInterval() {
    const now = Date.now()
    if (now - this.lastSettingsFetch < 60 * 1000) {
      return this.cachedAiTrainInterval
    }

    try {
      const aiIntervalSetting = await Setting.findBy('key', 'ai_train_interval')
      this.cachedAiTrainInterval = aiIntervalSetting
        ? Number.parseInt(aiIntervalSetting.value || '60')
        : 60
      this.lastSettingsFetch = now
    } catch (err) {
      // Keep using cached value if DB fetch fails
    }
    return this.cachedAiTrainInterval
  }

  /**
   * Logic for processing the AI training queue.
   * Staggers requests to the ML service to prevent CPU/RAM pressure.
   */
  private async runAiTrainingCycle(logger: any, mlService: MlPredictionService) {
    try {
      const aiTrainInterval = await this.getAiTrainInterval()
      const threshold = DateTime.now().minus({ hours: aiTrainInterval }).toSQL()

      // Find devices that have never been trained or have stale models
      const devices = await Device.query()
        .whereNull('last_trained_at')
        .orWhere('last_trained_at', '<=', threshold!)

      if (devices.length === 0) {
        return
      }

      let anyDeviceTrained = false

      for (const device of devices) {
        try {
          logger.info(
            `[CollectorProvider] Training AI for device ${device.id} (Name: ${device.name})`
          )
          await mlService.trainForDevice(device.id)
          anyDeviceTrained = true

          // Stagger training requests (1-5 min) to protect the server's compute resources.
          if (devices.indexOf(device) < devices.length - 1) {
            const offsetMinutes = Math.floor(Math.random() * 5) + 1
            logger.info(
              `[CollectorProvider] Staggering next training by ${offsetMinutes} minutes...`
            )
            await this.sleep(offsetMinutes * 60 * 1000)
          }
        } catch (err: any) {
          logger.error(
            `[CollectorProvider] Training failed for device ${device.id}: ${err.message}`
          )
        }
      }

      if (anyDeviceTrained) {
        logger.info('[CollectorProvider] AI training cycle completed.')
      }
    } catch (error: any) {
      logger.error(`[CollectorProvider] AI Training logic error: ${error.message}`)
    } finally {
      this.isAiTraining = false
    }
  }
}

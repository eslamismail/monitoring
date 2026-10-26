import type { ApplicationService } from '@adonisjs/core/types'
import { DateTime } from 'luxon'
import cron from 'node-cron'

// Static Imports
import Device from '#models/device'
import MetricCollectorService from '#services/metric_collector_service'
import MetricCacheService from '#services/metric_cache_service'
import MlPredictionService from '#services/ml_prediction_service'
import SettingsService from '#services/settings_service'
import { DeviceStatus } from '../app/enums/device_status.js'

/**
 * Provider to handle background tasks using node-cron.
 *
 * Orchestrates:
 * 1. Metric Collection: High-frequency polling of external devices (saved to in-memory cache).
 * 2. Cached Metrics Persistence: Batch saving raw collected metrics to MySQL every 5 minutes.
 * 3. Background Prediction: Periodic AI forecasting for active devices.
 * 4. AI Training Cycle: Triggering model retraining based on stale data.
 */
export default class CollectorProvider {
  constructor(protected app: ApplicationService) {}

  // Prevents concurrent execution of long-running tasks
  private isAiTraining = false
  private isCollecting = false
  private isPredicting = false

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
   * Called during application graceful shutdown.
   * Flushes any remaining metrics in the cache buffer to MySQL.
   */
  async shutdown() {
    try {
      const metricCache = await this.app.container.make(MetricCacheService)
      await metricCache.flush()
    } catch {
      // ignore shutdown flush errors
    }
  }

  /**
   * Registers all cron jobs and initializes service dependencies.
   */
  private async initScheduler() {
    const logger = await this.app.container.make('logger')
    const collector = await this.app.container.make(MetricCollectorService)
    const mlService = await this.app.container.make(MlPredictionService)
    const metricCache = await this.app.container.make(MetricCacheService)

    logger.info('[CollectorProvider] Initializing Professional Task Scheduler (node-cron)...')

    /**
     * JOB 1: Metric Collection
     * Frequency: Every 10 seconds.
     * Polls all devices for CPU, Memory, Disk, etc., and stores into cache.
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
     * JOB 2: Flush Cached Metrics to Database
     * Frequency: Every 5 minutes.
     * Batch inserts all raw collected metrics accumulated in cache into MySQL.
     */
    cron.schedule('*/5 * * * *', async () => {
      try {
        await metricCache.flush()
      } catch (error: any) {
        logger.error(`[CollectorProvider] Metrics Flush error: ${error.message}`)
      }
    })

    /**
     * JOB 3: Background Prediction
     * Frequency: Every 15 minutes.
     * Ensures all active devices have fresh AI insights even if no one is viewing them.
     */
    cron.schedule('*/15 * * * *', async () => {
      if (this.isPredicting) return
      this.isPredicting = true

      try {
        const devices = await Device.query().whereNot('status', DeviceStatus.DISABLED)
        logger.info(`[CollectorProvider] Found ${devices.length} active devices for prediction.`)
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
     * JOB 4: AI Training Check
     * Frequency: Every minute.
     * Identifies devices that need model retraining based on the system interval.
     */
    cron.schedule('* * * * *', async () => {
      if (this.isAiTraining) return
      this.isAiTraining = true
      await this.runAiTrainingCycle(logger, mlService)
    })
  }



  /**
   * Logic for processing the AI training queue.
   * Staggers requests to the ML service to prevent CPU/RAM pressure.
   */
  private async runAiTrainingCycle(logger: any, mlService: MlPredictionService) {
    try {
      // Fetch all active devices
      const devices = await Device.query().whereNot('status', DeviceStatus.DISABLED)
      if (devices.length === 0) {
        return
      }

      const settingsService = await this.app.container.make(SettingsService)
      const devicesToTrain: Device[] = []

      for (const device of devices) {
        const aiTrainInterval = await settingsService.get<number>(
          'ai_train_interval',
          24,
          device.user_id || undefined
        )
        const threshold = DateTime.now().minus({ hours: aiTrainInterval })
        if (!device.last_trained_at || device.last_trained_at <= threshold) {
          devicesToTrain.push(device)
        }
      }

      if (devicesToTrain.length === 0) {
        return
      }

      let anyDeviceTrained = false

      for (const device of devicesToTrain) {
        try {
          logger.info(
            `[CollectorProvider] Training AI for device ${device.id} (Name: ${device.name})`
          )
          await mlService.trainForDevice(device.id)
          anyDeviceTrained = true

          // Stagger training requests (1-5 min) to protect the server's compute resources.
          if (devicesToTrain.indexOf(device) < devicesToTrain.length - 1) {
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

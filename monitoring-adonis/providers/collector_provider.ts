import type { ApplicationService } from '@adonisjs/core/types'
import { DateTime } from 'luxon'
import cron from 'node-cron'

// Static Imports
import Setting from '#models/setting'
import Device from '#models/device'
import MetricCollectorService from '#services/metric_collector_service'
import MlPredictionService from '#services/ml_prediction_service'

/**
 * Provider to handle background tasks using node-cron.
 *
 * Separates Metric Collection (Frequent) and AI Training Check (Hourly).
 */
export default class CollectorProvider {
  constructor(protected app: ApplicationService) {}

  private isAiTraining = false
  private isCollecting = false
  private cachedAiTrainInterval = 60
  private lastSettingsFetch = 0
  private sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  async ready() {
    // Only schedule tasks if we are running the web server process
    if (this.app.getEnvironment() === 'web') {
      await this.initScheduler()
    }
  }

  private async initScheduler() {
    const logger = await this.app.container.make('logger')
    const collector = await this.app.container.make(MetricCollectorService)
    const mlService = await this.app.container.make(MlPredictionService)

    logger.info('[CollectorProvider] Initializing Professional Task Scheduler (node-cron)...')

    /**
     * JOB 1: Metric Collection
     * Frequency: Every 10 seconds
     * node-cron supports 6 segments (seconds included)
     */
    cron.schedule('*/10 * * * * *', async () => {
      if (this.isCollecting) return
      this.isCollecting = true

      try {
        // logger.debug('[CollectorProvider] Running Metrics Collection cycle...')
        await collector.collectAll()
      } catch (error: any) {
        logger.error(`[CollectorProvider] Metrics Collection error: ${error.message}`)
      } finally {
        this.isCollecting = false
      }
    })

    /**
     * JOB 2: AI Training Check
     * Frequency: Every 5 seconds
     */
    cron.schedule('* * * * *', async () => {
      if (this.isAiTraining) return
      this.isAiTraining = true
      await this.runAiTrainingCycle(logger, mlService)
    })

    logger.info('[CollectorProvider] Scheduler active: Metrics (60s), AI Training (60s).')
  }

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
      // Keep using cached value
    }
    return this.cachedAiTrainInterval
  }

  private async runAiTrainingCycle(
    logger: any,
    mlService: MlPredictionService
  ) {
    try {
      const aiTrainInterval = await this.getAiTrainInterval()
      const threshold = DateTime.now().minus({ hours: aiTrainInterval }).toSQL()

      const devices = await Device.query()
        .whereNull('last_trained_at')
        .orWhere('last_trained_at', '<=', threshold!)

      if (devices.length === 0) {
        logger.info('[CollectorProvider] No devices require AI training at this time.')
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

          // Add a random offset (1-5 minutes) between devices to protect CPU (4-core server)
          // except after the last device in the list
          if (devices.indexOf(device) < devices.length - 1) {
            const offsetMinutes = Math.floor(Math.random() * 5) + 1
            logger.info(
              `[CollectorProvider] Staggering next training by ${offsetMinutes} minutes to protect CPU...`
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
        logger.info('[CollectorProvider] AI training cycle completed and clients notified.')
      }
    } catch (error: any) {
      logger.error(`[CollectorProvider] AI Training logic error: ${error.message}`)
    } finally {
      this.isAiTraining = false
    }
  }
}

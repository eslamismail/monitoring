import type { ApplicationService } from '@adonisjs/core/types'
import { DateTime } from 'luxon'
import cron from 'node-cron'

// Static Imports
import Setting from '#models/setting'
import Device from '#models/device'
import MetricCollectorService from '#services/metric_collector_service'
import MlPredictionService from '#services/ml_prediction_service'
import BroadcastService from '#services/broadcast_service'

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
    const broadcast = await this.app.container.make(BroadcastService)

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
     * Frequency: Every hour at minute 0
     */
    cron.schedule('0 * * * *', async () => {
      logger.info('[CollectorProvider] Starting hourly AI Training check...')
      await this.runAiTrainingCycle(mlService, broadcast, logger)
    })

    logger.info('[CollectorProvider] Scheduler active: Metrics (10s), AI Training (Hourly).')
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
    mlService: MlPredictionService,
    broadcast: BroadcastService,
    logger: any
  ) {
    if (this.isAiTraining) {
      logger.warn('[CollectorProvider] AI Training already in progress, skipping cycle.')
      return
    }

    this.isAiTraining = true

    try {
      const aiTrainInterval = await this.getAiTrainInterval()
      const threshold = DateTime.now().minus({ minutes: aiTrainInterval }).toSQL()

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

          device.lastTrainedAt = DateTime.now()
          await device.save()
          anyDeviceTrained = true
        } catch (err: any) {
          logger.error(
            `[CollectorProvider] Training failed for device ${device.id}: ${err.message}`
          )
        }
      }

      if (anyDeviceTrained) {
        await broadcast.emit('ai_insights', 'ai_insights.updated', {
          updated_at: new Date().toISOString(),
        })
        logger.info('[CollectorProvider] AI training cycle completed and clients notified.')
      }
    } catch (error: any) {
      logger.error(`[CollectorProvider] AI Training logic error: ${error.message}`)
    } finally {
      this.isAiTraining = false
    }
  }
}

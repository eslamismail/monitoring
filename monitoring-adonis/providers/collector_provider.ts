import type { ApplicationService } from '@adonisjs/core/types'
import { DateTime } from 'luxon'

/**
 * Provider to handle background metric collection.
 *
 * This runs a periodic loop every 1 second to check for devices
 * that are due for polling based on their individual or global intervals.
 */
export default class CollectorProvider {
  constructor(protected app: ApplicationService) {}

  async ready() {
    // Only start the loop if we are running the web server process
    if (this.app.getEnvironment() === 'web') {
      this.startCollectionLoop()
    }
  }

  private lastSettingsFetch = 0
  private cachedAiTrainInterval = 60
  private isAiTraining = false

  private async getAiTrainInterval() {
    const now = Date.now()
    // Cache setting for 1 minute
    if (now - this.lastSettingsFetch < 60 * 1000) {
      return this.cachedAiTrainInterval
    }

    try {
      const { default: SettingModel } = await import('#models/setting')
      const aiIntervalSetting = await SettingModel.findBy('key', 'ai_train_interval')
      this.cachedAiTrainInterval = aiIntervalSetting
        ? Number.parseInt(aiIntervalSetting.value || '60')
        : 60
      this.lastSettingsFetch = now
    } catch (err) {
      // Keep using cached value on error
    }
    return this.cachedAiTrainInterval
  }

  private async runAiTrainingCheck(mlService: any, logger: any) {
    if (this.isAiTraining) return
    this.isAiTraining = true

    try {
      const aiTrainInterval = await this.getAiTrainInterval()
      const { default: DeviceModel } = await import('#models/device')

      // Optimized query: Find devices that haven't been trained for X minutes
      const threshold = DateTime.now().minus({ minutes: aiTrainInterval }).toSQL()

      const devices = await DeviceModel.query()
        .whereNull('last_trained_at')
        .orWhere('last_trained_at', '<=', threshold!)

      if (devices.length === 0) return

      const BroadcastService = await import('#services/broadcast_service').then((m) => m.default)
      const broadcast = await this.app.container.make(BroadcastService)

      let anyDeviceTrained = false

      for (const device of devices) {
        try {
          logger.info(
            `[CollectorProvider] Training AI for device ${device.id} (last trained: ${device.lastTrainedAt || 'never'})`
          )
          await mlService.trainForDevice(device.id)

          // Update last trained timestamp
          device.lastTrainedAt = DateTime.now()
          await device.save()
          anyDeviceTrained = true
        } catch (err: any) {
          logger.error(
            `[CollectorProvider] Failed to train AI for device ${device.id}: ${err.message}`
          )
        }
      }

      if (anyDeviceTrained) {
        logger.info('[CollectorProvider] AI models re-training cycle complete.')
        await broadcast.emit('ai_insights', 'ai_insights.updated', {
          updated_at: new Date().toISOString(),
        })
      }
    } catch (error: any) {
      logger.error(`[CollectorProvider] Background AI training loop error: ${error.message}`)
    } finally {
      this.isAiTraining = false
    }
  }

  private async startCollectionLoop() {
    try {
      const MetricCollectorService = await import('#services/metric_collector_service').then(
        (m) => m.default
      )
      const collector = await this.app.container.make(MetricCollectorService)
      const logger = await this.app.container.make('logger')

      const MlPredictionService = await import('#services/ml_prediction_service').then(
        (m) => m.default
      )
      const mlService = await this.app.container.make(MlPredictionService)

      logger.info('Starting background metric collection loop...')

      let isCollecting = false

      // Check for due devices every 1 second
      setInterval(async () => {
        if (isCollecting) return
        isCollecting = true
        try {
          await collector.collectAll()
        } catch (error: any) {
          logger.error(`[CollectorProvider] Background collection loop error: ${error.message}`)
        } finally {
          isCollecting = false
        }
      }, 1000)

      // AI training loop - check every second for due devices
      setInterval(() => this.runAiTrainingCheck(mlService, logger), 1000)
    } catch (err: any) {
      console.error('[CollectorProvider] Failed to initialize metric collector loop:', err)
    }
  }
}

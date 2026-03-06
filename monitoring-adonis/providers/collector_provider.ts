import type { ApplicationService } from '@adonisjs/core/types'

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

      let isAiTraining = false
      // Train AI models every hour (3600000 ms)

      const minutes = 1
      setInterval(
        async () => {
          if (isAiTraining) return
          isAiTraining = true
          try {
            logger.info('[CollectorProvider] Starting hourly AI models re-training...')
            const { default: DeviceModel } = await import('#models/device')
            const devices = await DeviceModel.query()
            const BroadcastService = await import('#services/broadcast_service').then(
              (m) => m.default
            )
            const broadcast = await this.app.container.make(BroadcastService)

            for (const device of devices) {
              try {
                await mlService.trainForDevice(device.id)
              } catch (err: any) {
                logger.error(
                  `[CollectorProvider] Failed to train AI for device ${device.id}: ${err.message}`
                )
              }
            }
            logger.info('[CollectorProvider] Hourly AI models re-training complete.')

            // Emit an update specifically for the AI Insights dashboard after training finishes
            await broadcast.emit('ai_insights', 'ai_insights.updated', {
              updated_at: new Date().toISOString(),
            })
          } catch (error: any) {
            logger.error(`[CollectorProvider] Background AI training loop error: ${error.message}`)
          } finally {
            isAiTraining = false
          }
        },
        minutes * 60 * 1000
      )
    } catch (err: any) {
      console.error('[CollectorProvider] Failed to initialize metric collector loop:', err)
    }
  }
}

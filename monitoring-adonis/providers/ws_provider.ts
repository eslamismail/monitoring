import type { ApplicationService } from '@adonisjs/core/types'
import ws from '../app/services/ws_service.js'

export default class WsProvider {
  constructor(protected app: ApplicationService) {}

  /**
   * Register bindings to the container
   */
  register() {}

  /**
   * The container bindings have booted
   */
  async boot() {}

  /**
   * The application has been booted
   */
  async start() {}

  /**
   * The process has been started
   */
  async ready() {
    process.nextTick(() => {
      ws.boot()
      this.startCollectionLoop()
    })
  }

  private async startCollectionLoop() {
    if (this.app.getEnvironment() === 'web') {
      try {
        const MetricCollectorService = await import('#services/metric_collector_service').then(
          (m) => m.default
        )
        const collector = await this.app.container.make(MetricCollectorService)
        const logger = await this.app.container.make('logger')

        // Every 10 seconds, check if any devices are due for an update based on their polling interval
        const seconds = 30
        setInterval(async () => {
          logger.info('Collecting metrics for devices')
          try {
            await collector.collectAll()
          } catch (error: any) {
            logger.error(`Background collection loop error: ${error.message}`)
          }
        }, seconds * 1000)
      } catch (err) {
        console.error('Failed to initialize metric collector loop:', err)
      }
    }
  }

  /**
   * Preparing to shutdown the app
   */
  async shutdown() {}
}

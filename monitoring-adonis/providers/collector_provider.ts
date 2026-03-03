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
    } catch (err: any) {
      console.error('[CollectorProvider] Failed to initialize metric collector loop:', err)
    }
  }
}

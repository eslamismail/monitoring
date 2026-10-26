import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import MetricCollectorService from '#services/metric_collector_service'
import MetricCacheService from '#services/metric_cache_service'

export default class CollectMetricsCommand extends BaseCommand {
  static commandName = 'monitoring:collect'
  static description = 'Collect metrics from all devices'

  @flags.boolean({ description: 'Run continuously in watch mode' })
  declare watch: boolean

  @flags.number({
    description:
      'Interval in seconds between tick checks in watch mode (DEPRECATED: Background poller now ticks every 1 second to respect individual device config)',
    default: 1,
  })
  declare interval: number

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(collector: MetricCollectorService, metricCache: MetricCacheService) {
    if (this.watch) {
      this.logger.info(`Starting live metric collection daemon (checking due devices every 1s)...`)

      let lastFlush = Date.now()
      const FLUSH_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes

      // Keep process alive and loop
      while (true) {
        await this.dispatchJobs(collector)

        // Check if 5 minutes have elapsed since last flush
        if (Date.now() - lastFlush >= FLUSH_INTERVAL_MS) {
          try {
            this.logger.info('Flushing cached metrics to database (5-minute interval)...')
            await metricCache.flush()
            lastFlush = Date.now()
          } catch (flushErr: any) {
            this.logger.error(`Failed to flush cached metrics: ${flushErr.message}`)
          }
        }

        await new Promise((resolve) => setTimeout(resolve, 1000)) // Always tick every 1 second to allow fine-grained polling speeds
      }
    } else {
      this.logger.info('Starting metric collection check...')
      await this.dispatchJobs(collector)
      // Flush immediately on one-off run
      await metricCache.flush()
    }
  }

  private async dispatchJobs(collector: MetricCollectorService) {
    try {
      await collector.collectAll()
    } catch (error: any) {
      this.logger.error(`Background collection loop error: ${error.message}`)
    }
  }
}

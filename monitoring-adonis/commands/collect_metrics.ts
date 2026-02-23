import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import MetricCollectorService from '#services/metric_collector_service'

export default class CollectMetricsCommand extends BaseCommand {
  static commandName = 'monitoring:collect'
  static description = 'Collect metrics from all devices'

  @flags.boolean({ description: 'Run continuously in watch mode' })
  declare watch: boolean

  @flags.number({
    description: 'Interval in seconds between collections in watch mode',
    default: 60,
  })
  declare interval: number

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(collector: MetricCollectorService) {
    if (this.watch) {
      this.logger.info(`Starting live metric collection (Interval: ${this.interval}s)...`)

      // Keep process alive and loop
      while (true) {
        await this.dispatchJobs(collector)
        await new Promise((resolve) => setTimeout(resolve, this.interval * 1000))
      }
    } else {
      this.logger.info('Starting metric collection...')
      await this.dispatchJobs(collector)
      this.logger.success('All collection jobs dispatched.')
    }
  }

  private async dispatchJobs(collector: MetricCollectorService) {
    const devices = await Device.all()
    for (const device of devices) {
      this.logger.debug(`Collecting metrics for device: ${device.name}`)
      await collector.collectForDevice(device)
    }
    this.logger.success(
      `Completed collection for ${devices.length} devices at ${new Date().toISOString()}`
    )
    // try {
    //     this.logger.debug(`Collecting metrics for device: ${device.name}`)
    //     // Run collection directly in this process to emit WebSockets
    //     await collector.collectForDevice(device).catch((e: any) => {
    //       this.logger.warning(`Device ${device.name} collection failed: ${e.message}`)
    //     })
    //   }
    //   if (this.watch) {
    //     this.logger.success(
    //       `Completed collection for ${devices.length} devices at ${new Date().toISOString()}`
    //     )
    //   }
    // } catch (error: any) {
    //   this.logger.error(`Failed to dispatch jobs: ${error.message}`)
    // }
  }
}

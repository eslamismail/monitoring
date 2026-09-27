import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import FakeMetricsGeneratorService from '#services/fake_metrics_generator_service'

export default class SeedFakeMetrics extends BaseCommand {
  static commandName = 'metrics:seed'
  static description =
    'Seed fake historical metrics for a device (defaults to device ID 12 for 30 days)'

  @flags.number({ description: 'Target device ID', alias: 'd', default: 12 })
  declare device: number

  @flags.number({ description: 'Number of days to seed back in time', default: 30 })
  declare days: number

  @flags.number({ description: 'Polling interval step in seconds', alias: 'i' })
  declare interval: number

  @flags.boolean({
    description: 'Clear existing metrics for the device before seeding',
    default: false,
  })
  declare clear: boolean

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(generator: FakeMetricsGeneratorService) {
    this.logger.info(`Starting fake metrics generator...`)

    const result = await generator.seedMetrics({
      deviceId: this.device,
      days: this.days,
      intervalSeconds: this.interval,
      clearExisting: this.clear,
      onProgress: (msg) => this.logger.info(msg),
    })

    this.logger.success(
      `Done! Seeded ${result.totalInserted} metrics for device #${result.deviceId} spanning ${this.days} days.`
    )
  }
}

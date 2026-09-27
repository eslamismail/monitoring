import { BaseSeeder } from '@adonisjs/lucid/seeders'
import FakeMetricsGeneratorService from '#services/fake_metrics_generator_service'
import logger from '@adonisjs/core/services/logger'

export default class FakeMetricsSeeder extends BaseSeeder {
  async run() {
    const generator = new FakeMetricsGeneratorService()

    await generator.seedMetrics({
      deviceId: 12,
      days: 30,
      clearExisting: false,
      onProgress: (msg) => logger.info(msg),
    })
  }
}


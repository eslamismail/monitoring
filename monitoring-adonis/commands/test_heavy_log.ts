import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Device from '#models/device'
import HeavyLoggingService from '#services/heavy_logging_service'
import app from '@adonisjs/core/services/app'

export default class TestHeavyLog extends BaseCommand {
  static commandName = 'test:heavy:log'
  static description = ''

  static options: CommandOptions = { startsApp: true }

  async run() {
    const device = await Device.query().first()
    if (!device) {
      this.logger.error('No device found')
      return
    }

    // Bypass the 15-minute check
    device.last_heavy_log_at = null
    await device.save()

    const heavyLogging = await app.container.make(HeavyLoggingService)
    await heavyLogging.trigger(device, { reconstruction_error: 1200, anomaly_score: 0.9 })

    this.logger.info(`Heavy log triggered for device ${device.id}`)
  }
}

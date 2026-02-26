import { BaseCommand } from '@adonisjs/core/ace'
import app from '@adonisjs/core/services/app'

export default class TestOffline extends BaseCommand {
  static commandName = 'test:offline'
  static description = 'Test the offline alert trigger natively'
  static options = { startApp: true }

  async run() {
    const Device = await import('#models/device').then((m) => m.default)
    const Mcs = await import('#services/metric_collector_service').then((m) => m.default)
    const mcs = await app.container.make(Mcs)

    const db = await import('@adonisjs/lucid/services/db').then((m) => m.default)
    await db.from('alerts').where('metric_type', 'offline').update({ operator: 'eq', threshold: 1 })
    this.logger.info('Force-updated offline alerts to eq 1')

    this.logger.info('Fetching first available device')
    const d = await Device.firstOrFail()
    this.logger.info(`Status before: ${d.status}`)

    const oldIp = d.ipAddress
    d.ipAddress = '10.255.255.255'
    await d.save()
    this.logger.info('Forced IP to 10.255.255.255 to simulate failure')

    try {
      this.logger.info('Collecting metrics...')
      const res = await mcs.collectForDevice(d, true)
      this.logger.info(`Success: ${res?.success}, Status after: ${d.status}`)
    } catch (e: any) {
      this.logger.error(`Error during collect: ${e.message}`)
    } finally {
      d.ipAddress = oldIp
      await d.save()
    }

    const incidents = await db.from('incidents').where('device_id', d.id).select('*')
    this.logger.info(`Incidents count: ${incidents.length}`)

    for (const i of incidents) {
      this.logger.info(`- Incident ${i.id}: ${i.message} (status: ${i.status})`)
    }
  }
}

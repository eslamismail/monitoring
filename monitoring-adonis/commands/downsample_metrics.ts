import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

export default class DownsampleMetrics extends BaseCommand {
  static commandName = 'downsample:metrics'
  static description =
    'Downsample old metrics to hourly averages to save space and improve performance'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    this.logger.info('Starting metrics downsampling...')

    try {
      const retentionDays = 30
      const cutoff = DateTime.now().minus({ days: retentionDays }).toFormat('yyyy-MM-dd HH:00:00')

      // Use a transaction to ensure data integrity
      await db.transaction(async (trx) => {
        this.logger.info(`Processing metrics older than ${cutoff}...`)

        // 1. Calculate hourly averages
        const averages = await trx
          .from('metrics')
          .where('collected_at', '<', cutoff)
          .groupByRaw(
            "device_id, metric_type, identifier, DATE_FORMAT(collected_at, '%Y-%m-%d %H:00:00')"
          )
          .select(
            'device_id',
            'metric_type',
            'identifier',
            db.raw('AVG(value) as value'),
            db.raw('MAX(unit) as unit'),
            db.raw("DATE_FORMAT(collected_at, '%Y-%m-%d %H:00:00') as collected_at")
          )

        if (averages.length === 0) {
          this.logger.info('No metrics found to downsample.')
          return
        }

        this.logger.info(`Found ${averages.length} hourly buckets. Optimizing database...`)

        // 2. Delete all old raw data
        const deleteCount = await trx.from('metrics').where('collected_at', '<', cutoff).delete()
        this.logger.info(`Deleted ${deleteCount} raw metric rows.`)

        // 3. Insert the averaged data back
        const records = averages.map((a) => ({
          deviceId: a.device_id,
          metricType: a.metric_type,
          identifier: a.identifier,
          value: a.value,
          unit: a.unit,
          collectedAt: DateTime.fromFormat(a.collected_at, 'yyyy-MM-dd HH:mm:ss'),
        }))

        const chunkSize = 500
        for (let i = 0; i < records.length; i += chunkSize) {
          const chunk = records.slice(i, i + chunkSize)
          await trx.table('metrics').insert(
            chunk.map((r) => ({
              device_id: r.deviceId,
              metric_type: r.metricType,
              identifier: r.identifier,
              value: r.value,
              unit: r.unit,
              collected_at: r.collectedAt.toSQL(),
            }))
          )
        }

        this.logger.success(`Successfully downsampled metrics older than ${retentionDays} days.`)
      })
    } catch (error) {
      this.logger.error(`Downsampling failed: ${error.message}`)
    }
  }
}

import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * metrics_rollups holds pre-aggregated buckets of the raw `metrics` history:
 *   bucket_seconds = 300  -> 5-minute buckets (serve 5m / 15m chart intervals)
 *   bucket_seconds = 3600 -> 1-hour buckets   (serve 1h / 6h chart intervals)
 *
 * Sum + count (not a stored average) so buckets can be merged incrementally on every flush
 * and re-grouped into wider intervals while keeping the exact AVG of the raw samples.
 * Long-range charts read a few hundred rows from here instead of re-averaging raw rows.
 */
export default class extends BaseSchema {
  protected tableName = 'metrics_rollups'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table
        .integer('device_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
      table.smallint('bucket_seconds').unsigned().notNullable()
      table.datetime('bucket_start').notNullable()
      table.string('metric_type', 64).notNullable()
      // NOT NULL ('' = no identifier) so the primary key de-duplicates correctly (NULLs never collide).
      table.string('identifier_key', 191).notNullable().defaultTo('')
      table.string('identifier').nullable()
      table.double('value_sum').notNullable()
      table.integer('sample_count').unsigned().notNullable()
      table.double('value_min').notNullable()
      table.double('value_max').notNullable()
      // Serves "one device, one granularity, time range" reads and per-device retention deletes.
      table.primary(['device_id', 'bucket_seconds', 'bucket_start', 'metric_type', 'identifier_key'])
    })

    // One-time backfill from existing history, one device at a time to keep each statement small.
    // Overwrites (not adds) so re-running the backfill is safe.
    this.defer(async (db) => {
      const devices = await db.from('devices').select('id')
      for (const { id } of devices) {
        await db.rawQuery(
          `INSERT INTO metrics_rollups
             (device_id, bucket_seconds, bucket_start, metric_type, identifier_key, identifier,
              value_sum, sample_count, value_min, value_max)
           SELECT device_id, 300, interval_start, metric_type, COALESCE(identifier, ''),
                  MAX(identifier), SUM(value), COUNT(*), MIN(value), MAX(value)
           FROM metrics
           WHERE device_id = ?
           GROUP BY device_id, interval_start, metric_type, COALESCE(identifier, '')
           ON DUPLICATE KEY UPDATE
             value_sum = VALUES(value_sum), sample_count = VALUES(sample_count),
             value_min = VALUES(value_min), value_max = VALUES(value_max)`,
          [id]
        )
        // Hourly buckets are derived from the 5-minute ones (far fewer rows to read).
        await db.rawQuery(
          `INSERT INTO metrics_rollups
             (device_id, bucket_seconds, bucket_start, metric_type, identifier_key, identifier,
              value_sum, sample_count, value_min, value_max)
           SELECT device_id, 3600, DATE_FORMAT(bucket_start, '%Y-%m-%d %H:00:00'), metric_type,
                  identifier_key, MAX(identifier), SUM(value_sum), SUM(sample_count),
                  MIN(value_min), MAX(value_max)
           FROM metrics_rollups
           WHERE device_id = ? AND bucket_seconds = 300
           GROUP BY device_id, DATE_FORMAT(bucket_start, '%Y-%m-%d %H:00:00'), metric_type,
                    identifier_key
           ON DUPLICATE KEY UPDATE
             value_sum = VALUES(value_sum), sample_count = VALUES(sample_count),
             value_min = VALUES(value_min), value_max = VALUES(value_max)`,
          [id]
        )
      }
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

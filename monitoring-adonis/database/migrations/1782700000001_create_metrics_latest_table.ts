import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * metrics_latest holds exactly one row per (device_id, metric_type, identifier): the newest sample.
 * "Latest value" reads hit this small table instead of running GROUP BY MAX(id) over the
 * multi-million row `metrics` history table, so they stay O(devices) as `metrics` grows.
 */
export default class extends BaseSchema {
  protected tableName = 'metrics_latest'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.integer('device_id').unsigned().notNullable()
        .references('id').inTable('devices').onDelete('CASCADE')
      table.string('metric_type', 64).notNullable()
      // NOT NULL ('' = no identifier) so the primary key de-duplicates correctly (NULLs never collide).
      table.string('identifier_key', 191).notNullable().defaultTo('')
      table.string('identifier').nullable()
      table.integer('metric_id').unsigned().nullable()
      table.decimal('value', 15, 4).notNullable()
      table.string('unit').nullable()
      table.json('metadata').nullable()
      table.timestamp('collected_at').notNullable()
      table.primary(['device_id', 'metric_type', 'identifier_key'])
      table.index(['metric_type', 'collected_at'], 'metrics_latest_type_time_idx')
    })

    // One-time backfill from history (uses metrics_optimization_idx).
    this.defer(async (db) => {
      await db.rawQuery(`
        INSERT INTO metrics_latest
          (device_id, metric_type, identifier_key, identifier, metric_id, value, unit, metadata, collected_at)
        SELECT m.device_id, m.metric_type, COALESCE(m.identifier, ''), m.identifier, m.id,
               m.value, m.unit, m.metadata, m.collected_at
        FROM metrics m
        INNER JOIN (
          SELECT MAX(id) AS max_id FROM metrics GROUP BY device_id, metric_type, identifier
        ) l ON l.max_id = m.id
        ON DUPLICATE KEY UPDATE metric_id = VALUES(metric_id)
      `)
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

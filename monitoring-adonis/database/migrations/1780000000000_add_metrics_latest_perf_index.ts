import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  public async up() {
    this.schema.raw(`
      CREATE INDEX idx_metrics_latest_perf 
      ON metrics (device_id, metric_type, collected_at DESC, value)
    `)
  }

  public async down() {
    this.schema.raw('DROP INDEX idx_metrics_latest_perf ON metrics')
  }
}

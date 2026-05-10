import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  public async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Add a virtual column for 5-minute intervals
      // Note: This requires MySQL 5.7+ or MariaDB 10.2+
      table.specificType(
        'interval_start',
        'DATETIME AS (TIMESTAMP(DATE(collected_at), MAKETIME(HOUR(collected_at), (MINUTE(collected_at) DIV 5) * 5, 0))) VIRTUAL'
      )
      
      // Index for the virtual column to speed up aggregation
      table.index(['device_id', 'metric_type', 'interval_start'], 'idx_metrics_interval_perf')
    })
  }

  public async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['device_id', 'metric_type', 'interval_start'], 'idx_metrics_interval_perf')
      table.dropColumn('interval_start')
    })
  }
}

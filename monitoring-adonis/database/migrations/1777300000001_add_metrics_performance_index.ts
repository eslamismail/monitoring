import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  public async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Composite index for grouping by device and type then getting MAX(collected_at)
      // Also includes value to cover the common dashboard queries
      table.index(
        ['device_id', 'metric_type', 'collected_at', 'value'],
        'metrics_dashboard_perf_idx'
      )
    })
  }

  public async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(
        ['device_id', 'metric_type', 'collected_at', 'value'],
        'metrics_dashboard_perf_idx'
      )
    })
  }
}

import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  public async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Index for optimized latest metrics retrieval: (device_id, metric_type, identifier, id DESC)
      // Including identifier is crucial for disks and network interfaces.
      table.index(['device_id', 'metric_type', 'identifier', 'id'], 'metrics_optimization_idx')
    })
  }

  public async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['device_id', 'metric_type', 'id'], 'metrics_optimization_idx')
    })
  }
}

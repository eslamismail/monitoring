import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.index(['device_id', 'collected_at'], 'metrics_device_collected_at_idx')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['device_id', 'collected_at'], 'metrics_device_collected_at_idx')
    })
  }
}

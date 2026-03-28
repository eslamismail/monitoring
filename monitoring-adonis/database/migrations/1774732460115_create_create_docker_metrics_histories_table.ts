import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'docker_metrics_histories'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
      table.string('container_id').notNullable()
      table.string('container_name').notNullable()
      table.decimal('cpu_percent', 5, 2).nullable()
      table.string('memory_usage').nullable()
      table.decimal('memory_percent', 5, 2).nullable()
      table.timestamp('created_at')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
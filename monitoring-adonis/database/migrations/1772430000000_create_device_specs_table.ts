import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_specs'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('device_id')
        .unsigned()
        .references('devices.id')
        .onDelete('CASCADE')
        .notNullable()
      table.integer('cpu_cores').nullable()
      table.decimal('ram_total_gb', 8, 2).nullable()
      table.decimal('storage_total_gb', 12, 2).nullable()
      table.string('os_name').nullable()
      table.string('os_version').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

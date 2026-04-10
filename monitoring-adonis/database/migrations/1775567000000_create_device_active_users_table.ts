import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_active_users'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
        .notNullable()
      table.string('ip_address').notNullable()
      table.timestamp('last_access', { useTz: true }).notNullable()
      table.boolean('is_active').defaultTo(true)

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      // Unique constraint to prevent duplicate IP records for the same device
      table.unique(['device_id', 'ip_address'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

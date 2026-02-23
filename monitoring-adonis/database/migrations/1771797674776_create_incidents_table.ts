import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'incidents'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('alert_id')
        .unsigned()
        .references('id')
        .inTable('alerts')
        .onDelete('CASCADE')
        .notNullable()
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
        .notNullable()
      table.string('status', 20).defaultTo('open')
      table.string('severity').notNullable()
      table.text('message').notNullable()
      table.decimal('triggered_value', 15, 4).notNullable()
      table.timestamp('triggered_at').notNullable()
      table.timestamp('acknowledged_at').nullable()
      table.timestamp('resolved_at').nullable()
      table
        .integer('acknowledged_by')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL')
        .nullable()
      table.text('notes').nullable()

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

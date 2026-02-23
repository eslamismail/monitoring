import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'alerts'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
        .nullable()
      table.string('name').notNullable()
      table.string('metric_type').notNullable()
      table.string('identifier').nullable()
      table.string('operator').notNullable()
      table.decimal('threshold', 15, 4).notNullable()
      table.string('severity').defaultTo('warning')
      table.integer('duration').defaultTo(0)
      table.boolean('is_active').defaultTo(true)

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

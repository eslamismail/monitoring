import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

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
      table.string('metric_type').notNullable()
      table.string('oid').nullable()
      table.string('identifier').nullable()
      table.decimal('value', 15, 4).notNullable()
      table.string('unit').nullable()
      table.json('metadata').nullable()
      table.timestamp('collected_at').notNullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

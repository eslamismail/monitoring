import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('devices', (table) => {
      table.dropColumn('device_group_id')
    })
    this.schema.dropTable('device_groups')
  }

  async down() {
    this.schema.createTable('device_groups', (table) => {
      table.increments('id').notNullable()
      table
        .integer('user_id')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
        .after('id')
      table.string('name').notNullable()
      table.string('color').nullable()
      table.text('description').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.schema.alterTable('devices', (table) => {
      table.integer('device_group_id').unsigned().nullable().after('user_id')
    })
  }
}

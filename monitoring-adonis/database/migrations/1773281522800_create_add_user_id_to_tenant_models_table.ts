import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'add_user_id_to_tenant_models'

  async up() {
    this.schema.alterTable('alerts', (table) => {
      table
        .integer('user_id')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
        .after('id')
    })

    this.schema.alterTable('device_groups', (table) => {
      table
        .integer('user_id')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
        .after('id')
    })

    this.schema.alterTable('incidents', (table) => {
      table
        .integer('user_id')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
        .after('id')
    })
  }

  async down() {
    this.schema.alterTable('alerts', (table) => {
      table.dropColumn('user_id')
    })
    this.schema.alterTable('device_groups', (table) => {
      table.dropColumn('user_id')
    })
    this.schema.alterTable('incidents', (table) => {
      table.dropColumn('user_id')
    })
  }
}

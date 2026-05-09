import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.boolean('db_monitor').defaultTo(false)
      table.string('db_type', 50).defaultTo('mysql')
      table.integer('db_port').defaultTo(3306)
      table.string('db_username').nullable()
      table.string('db_password').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('db_monitor')
      table.dropColumn('db_type')
      table.dropColumn('db_port')
      table.dropColumn('db_username')
      table.dropColumn('db_password')
    })
  }
}

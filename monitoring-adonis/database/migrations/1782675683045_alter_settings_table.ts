import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'settings'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // 1. Drop existing unique constraint on 'key'
      table.dropUnique(['key'])

      // 2. Add 'user_id' column
      table
        .integer('user_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
        .after('id')

      // 3. Add compound unique index on ['user_id', 'key']
      table.unique(['user_id', 'key'])
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      // 1. Drop compound unique index
      table.dropUnique(['user_id', 'key'])

      // 2. Drop user_id column
      table.dropColumn('user_id')

      // 3. Restore unique constraint on key
      table.unique(['key'])
    })
  }
}
import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  public async up() {
    this.schema.alterTable('roles', (table) => {
      table.dropColumns('name', 'guard_name')
    })

    this.schema.alterTable('permissions', (table) => {
      table.dropColumns('name', 'guard_name')
    })
  }

  public async down() {
    this.schema.alterTable('roles', (table) => {
      table.string('name').notNullable().unique()
      table.string('guard_name').notNullable()
    })
    this.schema.alterTable('permissions', (table) => {
      table.string('name').notNullable().unique()
      table.string('guard_name').notNullable()
    })
  }
}

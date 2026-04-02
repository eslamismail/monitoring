import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  public async up() {
    this.schema.alterTable('model_roles', (table) => {
      table
        .timestamp('created_at', { useTz: true })
        .notNullable()
        .defaultTo(this.now())
        .after('model_type')
      table.timestamp('updated_at', { useTz: true }).nullable().after('created_at')
    })

    this.schema.alterTable('model_permissions', (table) => {
      table
        .timestamp('created_at', { useTz: true })
        .notNullable()
        .defaultTo(this.now())
        .after('model_type')
      table.timestamp('updated_at', { useTz: true }).nullable().after('created_at')
    })

    this.schema.alterTable('role_permissions', (table) => {
      table
        .timestamp('created_at', { useTz: true })
        .notNullable()
        .defaultTo(this.now())
        .after('permission_id')
      table.timestamp('updated_at', { useTz: true }).nullable().after('created_at')
    })
  }

  public async down() {
    this.schema.alterTable('model_roles', (table) => {
      table.dropColumns('created_at', 'updated_at')
    })
    this.schema.alterTable('model_permissions', (table) => {
      table.dropColumns('created_at', 'updated_at')
    })
    this.schema.alterTable('role_permissions', (table) => {
      table.dropColumns('created_at', 'updated_at')
    })
  }
}

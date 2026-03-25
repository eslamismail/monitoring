import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  public async up() {
    // Ensuring a clean slate before creating tables
    await this.schema.dropTableIfExists('role_permissions')
    await this.schema.dropTableIfExists('model_permissions')
    await this.schema.dropTableIfExists('model_roles')
    await this.schema.dropTableIfExists('permissions')
    await this.schema.dropTableIfExists('roles')

    this.schema.createTable('roles', (table) => {
      table.increments('id')
      table.string('name').notNullable().unique()
      table.string('guard_name').notNullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).nullable()
    })

    this.schema.createTable('permissions', (table) => {
      table.increments('id')
      table.string('name').notNullable().unique()
      table.string('guard_name').notNullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).nullable()
    })

    this.schema.createTable('model_roles', (table) => {
      table.integer('role_id').unsigned().references('id').inTable('roles').onDelete('CASCADE')
      table.integer('model_id').unsigned().notNullable()
      table.string('model_type').notNullable()
      table.primary(['role_id', 'model_id', 'model_type'])
    })

    this.schema.createTable('model_permissions', (table) => {
      table.integer('permission_id').unsigned().references('id').inTable('permissions').onDelete('CASCADE')
      table.integer('model_id').unsigned().notNullable()
      table.string('model_type').notNullable()
      table.primary(['permission_id', 'model_id', 'model_type'])
    })

    this.schema.createTable('role_permissions', (table) => {
      table.integer('role_id').unsigned().references('id').inTable('roles').onDelete('CASCADE')
      table.integer('permission_id').unsigned().references('id').inTable('permissions').onDelete('CASCADE')
      table.primary(['role_id', 'permission_id'])
    })
  }

  public async down() {
    this.schema.dropTableIfExists('role_permissions')
    this.schema.dropTableIfExists('model_permissions')
    this.schema.dropTableIfExists('model_roles')
    this.schema.dropTableIfExists('permissions')
    this.schema.dropTableIfExists('roles')
  }
}

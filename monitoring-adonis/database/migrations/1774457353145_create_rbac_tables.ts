import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  public async up() {
    this.schema.raw('SET FOREIGN_KEY_CHECKS = 0')
    await this.schema.dropTableIfExists('model_has_permissions')
    await this.schema.dropTableIfExists('model_has_roles')
    await this.schema.dropTableIfExists('role_has_permissions')
    this.schema.raw('SET FOREIGN_KEY_CHECKS = 1')

    if (!(await this.schema.hasTable('roles'))) {
      this.schema.createTable('roles', (table) => {
        table.increments('id')
        table.string('name').notNullable().unique()
        table.string('guard_name').notNullable()
        table.timestamp('created_at', { useTz: true }).notNullable()
        table.timestamp('updated_at', { useTz: true }).nullable()
      })
    }

    if (!(await this.schema.hasTable('permissions'))) {
      this.schema.createTable('permissions', (table) => {
        table.increments('id')
        table.string('name').notNullable().unique()
        table.string('guard_name').notNullable()
        table.timestamp('created_at', { useTz: true }).notNullable()
        table.timestamp('updated_at', { useTz: true }).nullable()
      })
    }

    if (!(await this.schema.hasTable('model_roles'))) {
      this.schema.createTable('model_roles', (table) => {
        table.integer('role_id').unsigned().notNullable()
        table.integer('model_id').unsigned().notNullable()
        table.string('model_type', 100).notNullable()
        table.primary(['role_id', 'model_id', 'model_type'])
        table.foreign('role_id').references('id').inTable('roles').onDelete('CASCADE')
      })
    }

    if (!(await this.schema.hasTable('model_permissions'))) {
      this.schema.createTable('model_permissions', (table) => {
        table.integer('permission_id').unsigned().notNullable()
        table.integer('model_id').unsigned().notNullable()
        table.string('model_type', 100).notNullable()
        table.primary(['permission_id', 'model_id', 'model_type'])
        table.foreign('permission_id').references('id').inTable('permissions').onDelete('CASCADE')
      })
    }

    if (!(await this.schema.hasTable('role_permissions'))) {
      this.schema.createTable('role_permissions', (table) => {
        table.integer('role_id').unsigned().notNullable()
        table.integer('permission_id').unsigned().notNullable()
        table.primary(['role_id', 'permission_id'])
        table.foreign('role_id').references('id').inTable('roles').onDelete('CASCADE')
        table.foreign('permission_id').references('id').inTable('permissions').onDelete('CASCADE')
      })
    }
  }

  public async down() {
    this.schema.dropTableIfExists('role_permissions')
    this.schema.dropTableIfExists('model_permissions')
    this.schema.dropTableIfExists('model_roles')
    this.schema.dropTableIfExists('permissions')
    this.schema.dropTableIfExists('roles')
  }
}

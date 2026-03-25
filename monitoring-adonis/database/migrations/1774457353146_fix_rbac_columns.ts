import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  public async up() {
    this.schema.alterTable('roles', (table) => {
      table.string('slug').notNullable().after('id')
      table.string('title').nullable().after('slug')
      table.string('entity_type').nullable().after('title')
      table.string('entity_id').nullable().after('entity_type')
      table.string('scope').notNullable().defaultTo('default').after('entity_id')
      table.boolean('allowed').notNullable().defaultTo(true).after('scope')
    })

    this.schema.alterTable('permissions', (table) => {
      table.string('slug').notNullable().after('id')
      table.string('title').nullable().after('slug')
      table.string('entity_type').nullable().after('title')
      table.string('entity_id').nullable().after('entity_type')
      table.string('scope').notNullable().defaultTo('default').after('entity_id')
      table.boolean('allowed').notNullable().defaultTo(true).after('scope')
    })
  }

  public async down() {
    this.schema.alterTable('roles', (table) => {
      table.dropColumns('slug', 'title', 'entity_type', 'entity_id', 'scope', 'allowed')
    })
    this.schema.alterTable('permissions', (table) => {
      table.dropColumns('slug', 'title', 'entity_type', 'entity_id', 'scope', 'allowed')
    })
  }
}

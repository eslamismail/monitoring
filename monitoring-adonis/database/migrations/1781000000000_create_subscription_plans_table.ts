import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'subscription_plans'

  public async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.string('name', 50).notNullable()
      table.string('slug', 50).notNullable().unique()
      table.integer('max_devices').notNullable().defaultTo(0)
      table.integer('retention_days').notNullable().defaultTo(30)
      table.decimal('price', 10, 2).notNullable().defaultTo(0)
      table.string('billing_cycle', 20).notNullable().defaultTo('monthly')
      table.json('features').nullable()
      table.boolean('is_active').notNullable().defaultTo(true)

      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
  }

  public async down() {
    this.schema.dropTable(this.tableName)
  }
}

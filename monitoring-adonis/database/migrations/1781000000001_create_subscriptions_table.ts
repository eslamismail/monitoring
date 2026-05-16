import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'subscriptions'

  public async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.integer('user_id').unsigned().references('id').inTable('users').onDelete('CASCADE')
      table
        .integer('plan_id')
        .unsigned()
        .references('id')
        .inTable('subscription_plans')
        .onDelete('SET NULL')
      table.string('status', 20).notNullable().defaultTo('active')
      table.timestamp('start_date').notNullable()
      table.timestamp('end_date').nullable()
      table.timestamp('trial_ends_at').nullable()

      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
  }

  public async down() {
    this.schema.dropTable(this.tableName)
  }
}

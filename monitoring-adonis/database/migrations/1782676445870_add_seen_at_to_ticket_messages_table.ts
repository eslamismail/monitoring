import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'ticket_messages'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('seen_at').nullable().after('message')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('seen_at')
    })
  }
}

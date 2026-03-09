import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  public async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('last_heavy_log_at').nullable()
    })
  }

  public async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('last_heavy_log_at')
    })
  }
}

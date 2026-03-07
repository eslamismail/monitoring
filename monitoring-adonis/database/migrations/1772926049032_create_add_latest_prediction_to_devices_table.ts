import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  public async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.text('latest_prediction').nullable()
      table.timestamp('last_predicted_at').nullable()
    })
  }

  public async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('latest_prediction')
      table.dropColumn('last_predicted_at')
    })
  }
}

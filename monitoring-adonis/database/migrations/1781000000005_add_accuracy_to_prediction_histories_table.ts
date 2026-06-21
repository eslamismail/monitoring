import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'prediction_histories'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.decimal('accuracy', 5, 2).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('accuracy')
    })
  }
}

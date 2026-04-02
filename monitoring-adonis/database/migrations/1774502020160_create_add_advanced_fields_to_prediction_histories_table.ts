import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'prediction_histories'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.jsonb('reasons').nullable()
      table.integer('forecast_anomaly_minutes').nullable()
      table.boolean('is_recurring').defaultTo(false)
      table.string('confidence_label').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumns('reasons', 'forecast_anomaly_minutes', 'is_recurring', 'confidence_label')
    })
  }
}

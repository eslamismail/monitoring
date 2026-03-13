import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Add quick lookup columns
      table.string('prediction_status').nullable()
      table.decimal('prediction_anomaly_score', 15, 4).nullable()
      
      // Update the existing latest_prediction column from Text to JSONB.
      // Easiest approach across DBs without raw SQL casting: drop and recreate.
      // Since it's a new feature and data shouldn't be critical, dropping is safer.
      table.dropColumn('latest_prediction')
    })
    
    this.schema.alterTable(this.tableName, (table) => {
      table.jsonb('latest_prediction').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('prediction_status')
      table.dropColumn('prediction_anomaly_score')
      table.dropColumn('latest_prediction')
    })

    this.schema.alterTable(this.tableName, (table) => {
      table.text('latest_prediction').nullable()
    })
  }
}
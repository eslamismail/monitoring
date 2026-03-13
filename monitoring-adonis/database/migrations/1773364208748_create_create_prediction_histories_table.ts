import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'prediction_histories'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
        .notNullable()
      table.decimal('predicted_hours', 15, 4).nullable()
      table.decimal('predicted_days', 15, 4).nullable()
      table.timestamp('predicted_date').nullable()
      table.integer('predicted_users').nullable()
      table.string('status').nullable()
      table.string('quality_label').nullable()
      table.decimal('anomaly_score', 15, 4).nullable()
      table.decimal('confidence_score', 15, 4).nullable()
      table.decimal('reconstruction_error', 15, 4).nullable()
      table.jsonb('feature_importance').nullable()
      table.jsonb('solutions').nullable()
      
      table.timestamp('created_at')
      table.timestamp('updated_at')

      // Indexes for performance
      table.index(['device_id'])
      table.index(['status'])
      table.index(['anomaly_score']) // can use DESC in query 
      table.index(['created_at'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
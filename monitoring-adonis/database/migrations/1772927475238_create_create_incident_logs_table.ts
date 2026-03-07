import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'incident_logs'

  public async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.integer('device_id').unsigned().references('id').inTable('devices').onDelete('CASCADE')
      table.string('type').notNullable() // e.g., 'heavy_log', 'diag_dump'
      table.text('data').nullable() // JSON payload
      table.timestamp('created_at').notNullable()
    })
  }

  public async down() {
    this.schema.dropTable(this.tableName)
  }
}

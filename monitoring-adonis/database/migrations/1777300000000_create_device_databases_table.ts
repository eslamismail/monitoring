import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_databases'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('device_id')
        .unsigned()
        .references('id')
        .inTable('devices')
        .onDelete('CASCADE')
      table.string('label', 100).notNullable()
      table.string('db_type', 50).defaultTo('mysql')
      table.string('db_host', 255).defaultTo('127.0.0.1')
      table.integer('db_port').defaultTo(3306)
      table.string('db_username', 255).nullable()
      table.string('db_password', 500).nullable()
      table.boolean('is_active').defaultTo(true)
      table.timestamp('created_at')
      table.timestamp('updated_at')
    })

    // Migrate existing data from devices table (runs after createTable commits)
    this.defer(async (db) => {
      const devices = await db
        .from('devices')
        .where('db_monitor', true)
        .select('id', 'db_type', 'db_host', 'db_port', 'db_username', 'db_password')

      for (const d of devices) {
        await db.table('device_databases').insert({
          device_id: d.id,
          label: `${(d.db_type || 'mysql').toUpperCase()} Server`,
          db_type: d.db_type || 'mysql',
          db_host: d.db_host || '127.0.0.1',
          db_port: d.db_port || 3306,
          db_username: d.db_username,
          db_password: d.db_password,
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
        })
      }
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

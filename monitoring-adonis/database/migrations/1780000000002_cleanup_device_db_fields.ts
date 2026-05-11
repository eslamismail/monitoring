import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    // 1. Migrate any remaining data (idempotent)
    this.defer(async (db) => {
      const devices = await db
        .from('devices')
        .where('db_monitor', true)
        .select('id', 'db_type', 'db_host', 'db_port', 'db_username', 'db_password')

      for (const d of devices) {
        // Check if any database config already exists for this device to avoid duplicates
        const existing = await db
          .from('device_databases')
          .where('device_id', d.id)
          .andWhere('db_host', d.db_host || '127.0.0.1')
          .andWhere('db_port', d.db_port || 3306)
          .first()

        if (!existing) {
          await db.table('device_databases').insert({
            device_id: d.id,
            label: 'Primary Database',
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
      }
    })

    // 2. Drop the redundant columns
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('db_monitor')
      table.dropColumn('db_type')
      table.dropColumn('db_host')
      table.dropColumn('db_port')
      table.dropColumn('db_username')
      table.dropColumn('db_password')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.boolean('db_monitor').defaultTo(false)
      table.string('db_type', 50).defaultTo('mysql')
      table.string('db_host', 255).nullable()
      table.integer('db_port').nullable()
      table.string('db_username', 255).nullable()
      table.string('db_password', 500).nullable()
    })
  }
}

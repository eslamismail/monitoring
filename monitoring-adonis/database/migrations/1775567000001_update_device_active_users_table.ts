import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_active_users'

  async up() {
    // Helper to safely execute raw SQL and ignore errors (like column already exists)
    const runSafe = async (sql: string) => {
      try {
        await this.db.rawQuery(sql)
      } catch (err) {
        // console.log(`Migration notice: ${err.message}`)
      }
    }

    await runSafe(`ALTER TABLE ${this.tableName} ADD COLUMN local_port INT NULL`)
    await runSafe(`ALTER TABLE ${this.tableName} ADD COLUMN remote_port INT NULL`)
    await runSafe(`ALTER TABLE ${this.tableName} ADD COLUMN protocol VARCHAR(255) NULL`)
    await runSafe(`ALTER TABLE ${this.tableName} ADD COLUMN state VARCHAR(255) NULL`)
    await runSafe(`ALTER TABLE ${this.tableName} ADD COLUMN process_name VARCHAR(255) NULL`)

    // Satisfy FK by adding a plain index before dropping the unique one
    await runSafe(
      `CREATE INDEX device_active_users_device_id_index ON ${this.tableName} (device_id)`
    )

    // Drop old unique constraint
    await runSafe(
      `ALTER TABLE ${this.tableName} DROP INDEX device_active_users_device_id_ip_address_unique`
    )

    // Add new unique composite constraint
    await runSafe(
      `ALTER TABLE ${this.tableName} ADD UNIQUE INDEX device_active_users_conn_unique (device_id, ip_address, local_port, remote_port, protocol)`
    )
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['device_id', 'ip_address', 'local_port', 'remote_port', 'protocol'])
      table.dropColumn('local_port')
      table.dropColumn('remote_port')
      table.dropColumn('protocol')
      table.dropColumn('state')
      table.dropColumn('process_name')

      table.unique(['device_id', 'ip_address'])
    })
  }
}

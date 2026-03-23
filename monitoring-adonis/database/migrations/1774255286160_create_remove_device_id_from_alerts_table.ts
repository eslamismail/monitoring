import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'alerts'

  async up() {
    // 1. Dynamically find the foreign key name for device_id
    const [rows] = (await this.db.rawQuery(
      `
      SELECT CONSTRAINT_NAME 
      FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE 
      WHERE TABLE_NAME = ? 
        AND COLUMN_NAME = 'device_id' 
        AND TABLE_SCHEMA = DATABASE()
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `,
      [this.tableName]
    )) as [any[], any]

    // 2. Drop any found foreign keys
    for (const row of rows) {
      const fkName = row.CONSTRAINT_NAME || row.constraint_name
      if (fkName) {
        await this.db.rawQuery(`ALTER TABLE ${this.tableName} DROP FOREIGN KEY ${fkName}`)
      }
    }

    // 3. Drop the column
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('device_id')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('device_id').nullable()
    })
  }
}

import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'alerts'

  async up() {
    // 1. Standardize identifier: update NULL to ''
    await this.db.from(this.tableName).whereNull('identifier').update({ identifier: '' })

    // 2. Alter columns to be shorter and identifier to be NOT NULL
    // This is necessary to avoid "Specified key was too long" error in MySQL
    this.schema.alterTable(this.tableName, (table) => {
      table.string('metric_type', 50).notNullable().alter()
      table.string('identifier', 100).notNullable().defaultTo('').alter()
      table.string('operator', 10).notNullable().alter()
      table.string('severity', 20).notNullable().defaultTo('warning').alter()

      // 3. Add unique constraint on the rule definition
      table.unique(['user_id', 'metric_type', 'identifier', 'operator', 'threshold', 'severity'], {
        indexName: 'alerts_unique_rule_idx',
      })
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(
        ['user_id', 'metric_type', 'identifier', 'operator', 'threshold', 'severity'],
        'alerts_unique_rule_idx'
      )
      table.string('identifier').nullable().alter()
    })
  }
}

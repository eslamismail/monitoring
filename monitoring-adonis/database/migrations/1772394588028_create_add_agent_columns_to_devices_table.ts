import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('agent_port').defaultTo(3001).after('winrm_verify_ssl')
      table.string('agent_token').nullable().after('agent_port')
      table.boolean('agent_use_https').defaultTo(false).after('agent_token')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('agent_port')
      table.dropColumn('agent_token')
      table.dropColumn('agent_use_https')
    })
  }
}

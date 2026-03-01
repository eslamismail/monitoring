import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('winrm_port').defaultTo(5985).after('snmp_retries')
      table.boolean('winrm_use_https').defaultTo(false).after('winrm_port')
      table.string('winrm_username').nullable().after('winrm_use_https')
      table.string('winrm_password').nullable().after('winrm_username')
      table.boolean('winrm_verify_ssl').defaultTo(false).after('winrm_password')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('winrm_port')
      table.dropColumn('winrm_use_https')
      table.dropColumn('winrm_username')
      table.dropColumn('winrm_password')
      table.dropColumn('winrm_verify_ssl')
    })
  }
}

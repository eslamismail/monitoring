import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'devices'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('name').notNullable()
      table.string('hostname').nullable()
      table.string('ip_address').nullable()
      table.tinyint('snmp_version').defaultTo(2)
      table.string('snmp_community').nullable()
      table.string('snmp_username').nullable()
      table.string('snmp_auth_protocol').nullable()
      table.string('snmp_auth_password').nullable()
      table.string('snmp_priv_protocol').nullable()
      table.string('snmp_priv_password').nullable()
      table.string('snmp_security_level').nullable()
      table.integer('snmp_port').defaultTo(161)
      table.integer('snmp_timeout').defaultTo(5)
      table.integer('snmp_retries').defaultTo(1)
      table.integer('polling_interval').defaultTo(60)
      table.string('gpu_oid').nullable()
      table.string('status').defaultTo('unknown')
      table.json('tags').nullable()
      table.text('notes').nullable()
      table.string('sys_name').nullable()
      table.text('sys_descr').nullable()
      table.string('sys_location').nullable()
      table.string('sys_contact').nullable()
      table.timestamp('last_polled_at').nullable()
      table.timestamp('last_successful_poll_at').nullable()

      table
        .integer('user_id')
        .unsigned()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL')
        .nullable()
      table.integer('device_group_id').unsigned().nullable() // Will add reference after creating groups table

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

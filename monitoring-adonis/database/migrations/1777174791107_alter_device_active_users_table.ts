import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_active_users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('reverse_dns').nullable().after('isp')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('reverse_dns')
    })
  }
}

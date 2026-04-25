import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'device_active_users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('city').nullable()
      table.string('region').nullable()
      table.string('country').nullable()
      table.string('country_code').nullable()
      table.string('isp').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('city')
      table.dropColumn('region')
      table.dropColumn('country')
      table.dropColumn('country_code')
      table.dropColumn('isp')
    })
  }
}

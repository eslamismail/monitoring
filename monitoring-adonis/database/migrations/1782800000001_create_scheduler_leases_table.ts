import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A single-row lease that decides which backend process runs the background schedulers
 * (collection, flush, predictions, AI training).
 *
 * During a blue/green deploy two backend processes run side by side for a short time;
 * without the lease both would poll every device and write duplicate metrics.
 */
export default class extends BaseSchema {
  protected tableName = 'scheduler_leases'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.string('name', 64).primary()
      table.string('owner', 191).notNullable()
      table.datetime('expires_at').notNullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}

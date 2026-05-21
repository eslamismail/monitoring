import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'metrics'

  public async up() {
    // 1. Rebuild the index idx_metrics_interval_perf to clear any secondary index corruption
    try {
      await this.db.rawQuery(`ALTER TABLE ${this.tableName} DROP INDEX idx_metrics_interval_perf`)
    } catch (e) {
      // Ignore if index doesn't exist
    }

    await this.db.rawQuery(`
      ALTER TABLE ${this.tableName} 
      ADD INDEX idx_metrics_interval_perf (device_id, metric_type, interval_start)
    `)

    // 2. Rebuild the entire InnoDB table to resolve any clustered index/page corruption
    await this.db.rawQuery(`ALTER TABLE ${this.tableName} ENGINE=InnoDB`)
  }

  public async down() {
    // Reverting the migration still requires a valid index
    try {
      await this.db.rawQuery(`ALTER TABLE ${this.tableName} DROP INDEX idx_metrics_interval_perf`)
    } catch (e) {
      // Ignore if index doesn't exist
    }

    await this.db.rawQuery(`
      ALTER TABLE ${this.tableName} 
      ADD INDEX idx_metrics_interval_perf (device_id, metric_type, interval_start)
    `)
  }
}

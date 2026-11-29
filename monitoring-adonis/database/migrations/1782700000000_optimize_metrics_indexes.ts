import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Metrics index cleanup:
 *  - Drop metrics_dashboard_perf_idx: exact duplicate of idx_metrics_latest_perf (only ASC/DESC differs),
 *    it doubles write cost with no read benefit.
 *  - Make the 5-min interval index covering (add `value`) so the ML aggregation never touches the clustered row.
 *  - Add a standalone collected_at index so retention DELETE / downsampling can range-scan
 *    instead of full-table scanning.
 */
export default class extends BaseSchema {
  protected tableName = 'metrics'

  private async dropIfExists(name: string) {
    const [rows] = await this.db.rawQuery(
      `SELECT 1 FROM information_schema.statistics
       WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1`,
      [this.tableName, name]
    )
    if (rows.length) await this.db.rawQuery(`ALTER TABLE ${this.tableName} DROP INDEX ${name}`)
  }

  private async exists(name: string) {
    const [rows] = await this.db.rawQuery(
      `SELECT 1 FROM information_schema.statistics
       WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1`,
      [this.tableName, name]
    )
    return rows.length > 0
  }

  public async up() {
    // Idempotent (MySQL DDL is not transactional, a previous run may have partially applied).
    // ADD before DROP: the device_id foreign key always needs some index starting with device_id.
    if (!(await this.exists('idx_metrics_interval_cover'))) {
      await this.db.rawQuery(
        `ALTER TABLE ${this.tableName} ADD INDEX idx_metrics_interval_cover (device_id, metric_type, interval_start, value)`
      )
    }
    if (!(await this.exists('idx_metrics_collected_at'))) {
      await this.db.rawQuery(
        `ALTER TABLE ${this.tableName} ADD INDEX idx_metrics_collected_at (collected_at)`
      )
    }

    await this.dropIfExists('metrics_dashboard_perf_idx')
    await this.dropIfExists('idx_metrics_interval_perf')
  }

  public async down() {
    await this.dropIfExists('idx_metrics_interval_cover')
    await this.dropIfExists('idx_metrics_collected_at')
    await this.db.rawQuery(`
      ALTER TABLE ${this.tableName}
        ADD INDEX idx_metrics_interval_perf (device_id, metric_type, interval_start),
        ADD INDEX metrics_dashboard_perf_idx (device_id, metric_type, collected_at, value)
    `)
  }
}

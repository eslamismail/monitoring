import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import StorageService from '#services/storage_service'
import BroadcastService from '#services/broadcast_service'
import Device from '#models/device'
import env from '#start/env'
import got from 'got'

export default class PurgeData extends BaseCommand {
  static commandName = 'monitoring:purge'
  static description = 'Purge all metrics, logs, and ML models while keeping settings intact'

  static options: CommandOptions = {
    startApp: true,
  }

  @flags.boolean({ description: 'Skip the confirmation prompt', alias: 'f' })
  declare force: boolean

  @inject()
  async run(storage: StorageService, broadcast: BroadcastService) {
    const confirm =
      this.force ||
      (await this.prompt.confirm(
        'Are you sure you want to purge ALL metrics, logs, and models? This action is irreversible.'
      ))

    if (!confirm) {
      this.logger.info('Purge cancelled.')
      return
    }

    this.logger.info('🚀 Starting system-wide data purge...')

    // 1. Clear Database Tables
    // Children before parents (incident_logs -> incidents). metrics_rollups holds
    // the 5m/1h aggregates the charts read, so it must be cleared with metrics.
    const tablesToClear = [
      'metrics_rollups',
      'metrics',
      'docker_metrics_histories',
      'prediction_histories',
      'incident_logs',
      'incidents',
      'device_active_users',
    ]

    for (const table of tablesToClear) {
      try {
        if (!(await db.connection().schema.hasTable(table))) {
          this.logger.info(`Table ${table} does not exist, skipping.`)
          continue
        }
        this.logger.info(`Cleaning table: ${table}...`)
        await this.clearTable(table)
        this.logger.success(`Table ${table} cleared.`)
      } catch (error) {
        this.logger.error(`Failed to clear table ${table}: ${error.message}`)
      }
    }

    // 2. Reset Device ML Fields
    try {
      this.logger.info('Resetting device ML status and training cache...')
      await Device.query().update({
        last_trained_at: null,
        last_predicted_at: null,
        consecutive_anomalies: 0,
        last_heavy_log_at: null,
        latest_prediction: null,
        prediction_status: 'healthy',
        prediction_anomaly_score: 0,
      })
      this.logger.success('Device status fields reset.')
    } catch (error) {
      this.logger.error(`Failed to reset device fields: ${error.message}`)
    }

    // 3. Clear Storage Files
    try {
      this.logger.info('Deleting storage/logs/incidents...')
      await storage.deleteDir('logs/incidents')

      this.logger.info('Deleting storage/models...')
      await storage.deleteDir('models')

      this.logger.success('Storage directories cleared.')
    } catch (error) {
      this.logger.error(`Failed to clear storage directories: ${error.message}`)
    }

    // 4. Notify ML Service
    try {
      const mlUrl = env.get('ML_SERVICE_URL', 'http://127.0.0.1:5001')
      this.logger.info(`Notifying ML service at ${mlUrl}...`)
      await got.delete(`${mlUrl}/models`, {
        timeout: { request: 5000 },
        retry: { limit: 0 },
      })
      this.logger.success('ML service cache cleared.')
    } catch (error) {
      this.logger.warning(`Could not reach ML service to clear cache: ${error.message}`)
    }

    // 5. Broadcast Updates — to each user's own room (no global broadcast)
    try {
      const users = await db.from('users').select('id')
      for (const { id } of users) {
        await broadcast.emitToUser(id, 'dashboard.updated', { refresh: true })
        await broadcast.emitToUser(id, 'system.notification', {
          message: 'System data has been purged successfully.',
          type: 'success',
        })
      }
      this.logger.success('Broadcast notifications sent.')
    } catch (error) {
      this.logger.error(`Failed to broadcast updates: ${error.message}`)
    }

    this.logger.success('✨ Purge complete. All metrics, logs, and models have been removed.')
  }

  /**
   * TRUNCATE is instant even on very large tables (metrics can hold millions of
   * rows) where DELETE would take minutes and bloat the binlog. Falls back to
   * DELETE if TRUNCATE is not permitted. Uses one pinned connection so the
   * FOREIGN_KEY_CHECKS toggle applies to the same session.
   */
  private async clearTable(table: string) {
    const trx = await db.transaction()
    try {
      await trx.rawQuery('SET FOREIGN_KEY_CHECKS = 0')
      try {
        await trx.rawQuery('TRUNCATE TABLE ??', [table])
      } catch {
        await trx.from(table).delete()
      }
      await trx.rawQuery('SET FOREIGN_KEY_CHECKS = 1')
      await trx.commit()
    } catch (error) {
      await trx.rollback().catch(() => {})
      throw error
    }
  }

  /** Close DB connections so the process exits once the purge is done. */
  async completed() {
    await db.manager.closeAll()
  }
}

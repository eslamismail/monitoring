import { BaseCommand } from '@adonisjs/core/ace'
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

  @inject()
  async run(storage: StorageService, broadcast: BroadcastService) {
    const confirm = await this.prompt.confirm(
      'Are you sure you want to purge ALL metrics, logs, and models? This action is irreversible.'
    )

    if (!confirm) {
      this.logger.info('Purge cancelled.')
      return
    }

    this.logger.info('🚀 Starting system-wide data purge...')

    // 1. Clear Database Tables
    const tablesToClear = [
      'metrics',
      'docker_metrics_histories',
      'prediction_histories',
      'incidents',
      'incident_logs',
      'device_active_users',
    ]

    for (const table of tablesToClear) {
      try {
        this.logger.info(`Cleaning table: ${table}...`)
        await db.from(table).delete()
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

    // 5. Broadcast Updates
    try {
      await broadcast.broadcast('dashboard.updated', { refresh: true })
      await broadcast.broadcast('system.notification', {
        message: 'System data has been purged successfully.',
        type: 'success',
      })
      this.logger.success('Broadcast notifications sent.')
    } catch (error) {
      this.logger.error(`Failed to broadcast updates: ${error.message}`)
    }

    this.logger.success('✨ Purge complete. All metrics, logs, and models have been removed.')
  }
}

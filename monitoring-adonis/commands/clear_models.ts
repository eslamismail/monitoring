import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import BroadcastService from '#services/broadcast_service'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import MlPredictionService from '#services/ml_prediction_service'
import HeavyLoggingService from '#services/heavy_logging_service'
import Incident from '#models/incident'
import IncidentLog from '#models/incident_log'

export default class ClearModels extends BaseCommand {
  static commandName = 'clear:models'
  static description = 'Clear trained ML models, scalers, and reset device training cache'

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(
    mlService: MlPredictionService,
    heavyLogging: HeavyLoggingService,
    broadcastService: BroadcastService
  ) {
    this.logger.info('Starting ML cache, models, and heavy log clearance...')

    try {
      this.logger.info('Fetching devices to clear their models...')
      const devices = await Device.query().select('id', 'name')

      let deletedCount = 0
      for (const device of devices) {
        await mlService.deleteModels(device.id, device)
        await heavyLogging.deleteLogs(device.id)
        deletedCount++
      }

      this.logger.success(
        `Models and heavy logs successfully cleared for ${deletedCount} device(s).`
      )
    } catch (error: any) {
      this.logger.error(`Failed to clear model files: ${error.message}`)
    }

    try {
      this.logger.info('Resetting device training and heavy log cache in database...')
      await Device.query().update({
        last_trained_at: null,
        consecutive_anomalies: 0,
        last_heavy_log_at: null,
      })
      await Incident.query().delete()
      await IncidentLog.query().delete()
      this.logger.success('Database cache and forensic logs successfully reset.')
    } catch (error: any) {
      this.logger.error(`Failed to reset database cache: ${error.message}`)
    }

    // Broadcast updates to all connected users after everything is done
    await broadcastService.broadcast('ai_insights.updated', {
      message: 'AI models, heavy logs, and training cache have been cleared successfully.',
      refresh: true,
    })

    await broadcastService.broadcast('dashboard.updated', {
      refresh: true,
    })

    // Send a general system notification for the snackbar
    await broadcastService.broadcast('system.notification', {
      message: 'Neural AI models have been reset across the system.',
      type: 'success',
    })

    this.logger.warning(
      'NOTE: Restart the monitoring server to clear the in-memory cache of the prediction service.'
    )
    this.logger.info('Done.')
    process.exit(0)
  }
}

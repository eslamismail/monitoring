import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import MlPredictionService from '#services/ml_prediction_service'
import Incident from '#models/incident'

export default class ClearModels extends BaseCommand {
  static commandName = 'clear:models'
  static description = 'Clear trained ML models, scalers, and reset device training cache'

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(mlService: MlPredictionService) {
    this.logger.info('Starting ML cache and model clearance...')

    try {
      this.logger.info('Fetching devices to clear their models...')
      const devices = await Device.query().select('id')

      let deletedCount = 0
      for (const device of devices) {
        await mlService.deleteModels(device.id)
        deletedCount++
      }

      this.logger.success(`Models successfully cleared for ${deletedCount} device(s).`)
    } catch (error: any) {
      this.logger.error(`Failed to delete models using deleteModels: ${error.message}`)
    }

    try {
      this.logger.info('Resetting device training cache in database...')
      await Device.query().update({ last_trained_at: null, consecutive_anomalies: 0 })
      await Incident.query().delete()
      this.logger.success('Device training cache successfully reset in database.')
    } catch (error: any) {
      this.logger.error(`Failed to reset database cache: ${error.message}`)
    }

    this.logger.warning(
      'NOTE: Restart the monitoring server to clear the in-memory cache of the prediction service.'
    )
    this.logger.info('Done.')
    return 1
  }
}

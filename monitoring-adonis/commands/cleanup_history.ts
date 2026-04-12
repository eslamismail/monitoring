import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Setting from '#models/setting'

export default class CleanupHistory extends BaseCommand {
  static commandName = 'monitoring:cleanup-history'
  static description = 'Remove old AI prediction history records to save space'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    this.logger.info('Starting AI history cleanup...')

    try {
      // Get retention from settings or default to 30 days
      const retentionSetting = await Setting.findBy('key', 'data_retention_days')
      const retentionDays = retentionSetting ? Number(retentionSetting.value || '30') : 30
      
      const cutoff = DateTime.now().minus({ days: retentionDays }).toSQL()

      this.logger.info(`Cleaning up AI history older than ${retentionDays} days (${cutoff})...`)

      const deleteCount = await db
        .from('prediction_histories')
        .where('created_at', '<', cutoff!)
        .delete()

      this.logger.success(`Successfully removed ${deleteCount} old AI history records.`)
    } catch (error: any) {
      this.logger.error(`AI history cleanup failed: ${error.message}`)
    }
  }
}

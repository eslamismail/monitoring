import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Setting from '#models/setting'
import { normalizeRetentionDays } from '#services/settings_service'

export default class CleanupHistory extends BaseCommand {
  static commandName = 'monitoring:cleanup-history'
  static description = 'Remove old AI prediction history records to save space'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    this.logger.info('Starting AI history cleanup...')

    try {
      // 1. Fetch all users
      const users = await db.from('users').select('id')
      const customUserIds: number[] = []
      let totalDeleted = 0

      // 2. Loop through users and delete their old histories if they have a custom setting
      for (const user of users) {
        const retentionSetting = await Setting.query()
          .where('key', 'data_retention_days')
          .where('userId', user.id)
          .first()

        if (retentionSetting) {
          customUserIds.push(user.id)
          const days = normalizeRetentionDays(retentionSetting.value)
          if (days === null) continue // 0 = keep forever
          const cutoff = DateTime.now().minus({ days }).toFormat('yyyy-MM-dd HH:mm:ss')

          const count = await db
            .from('prediction_histories')
            .whereIn('device_id', db.from('devices').select('id').where('user_id', user.id))
            .where('created_at', '<', cutoff)
            .delete()

          totalDeleted += count as any
        }
      }

      // 3. For any other user / device, clean up using global setting
      const globalRetentionSetting = await Setting.query()
        .where('key', 'data_retention_days')
        .whereNull('userId')
        .first()
      const globalDays = normalizeRetentionDays(globalRetentionSetting?.value)
      if (globalDays === null) {
        this.logger.success(`Removed ${totalDeleted} old AI history records (global retention: keep forever).`)
        return
      }
      const globalCutoff = DateTime.now()
        .minus({ days: globalDays })
        .toFormat('yyyy-MM-dd HH:mm:ss')

      let query = db.from('prediction_histories').where('created_at', '<', globalCutoff)
      if (customUserIds.length > 0) {
        // Exclude devices belonging to custom users
        query = query.whereNotIn(
          'device_id',
          db.from('devices').select('id').whereIn('user_id', customUserIds)
        )
      }
      const globalDeleteCount = await query.delete()
      totalDeleted += globalDeleteCount as any

      this.logger.success(`Successfully removed ${totalDeleted} old AI history records.`)
    } catch (error: any) {
      this.logger.error(`AI history cleanup failed: ${error.message}`)
    }
  }
}

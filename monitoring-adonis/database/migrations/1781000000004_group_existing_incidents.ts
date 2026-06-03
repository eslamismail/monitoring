import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    // 1. Fetch all incidents ordered by alert, device, and trigger time
    const [rows] = (await this.db.rawQuery(
      `SELECT id, alert_id, device_id 
       FROM incidents 
       ORDER BY alert_id ASC, device_id ASC, triggered_at ASC, id ASC`
    )) as [any[], any]

    // 2. Reset all parent_id values first so re-runs are idempotent
    await this.db.rawQuery('UPDATE incidents SET parent_id = NULL')

    // 3. Simple grouping:
    //    - The FIRST (oldest) incident per (alert_id, device_id) becomes the parent.
    //    - ALL subsequent incidents for the same pair become children of that parent.
    const firstPerGroup: Record<string, number> = {}

    for (const row of rows) {
      const id: number = row.id
      const alertId: number = row.alert_id ?? row.alertId
      const deviceId: number = row.device_id ?? row.deviceId

      if (alertId === undefined || deviceId === undefined) continue

      const key = `${deviceId}_${alertId}`

      if (firstPerGroup[key] === undefined) {
        // First incident → parent (leave parent_id as NULL)
        firstPerGroup[key] = id
      } else {
        // All subsequent → children of the first
        await this.db.rawQuery('UPDATE incidents SET parent_id = ? WHERE id = ?', [
          firstPerGroup[key],
          id,
        ])
      }
    }
  }

  async down() {
    // Reset all parent_id fields back to null
    await this.db.rawQuery('UPDATE incidents SET parent_id = NULL')
  }
}


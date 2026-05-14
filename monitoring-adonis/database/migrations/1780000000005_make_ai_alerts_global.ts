import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'alerts'

  async up() {
    // 1. Drop old unique index
    try {
      await this.schema.alterTable(this.tableName, (table) => {
        table.dropUnique(['user_id', 'metric_type', 'identifier', 'operator', 'threshold', 'severity'], 'alerts_unique_rule_idx')
      })
    } catch (e) {
      // Ignore if index doesn't exist (e.g. from a failed previous run)
    }



    // 2. Deduplicate ai_anomaly alerts and make them global
    const aiAlerts = await this.db.from(this.tableName).where('metric_type', 'ai_anomaly').orderBy('created_at', 'asc')
    if (aiAlerts.length > 0) {
      const first = aiAlerts[0]
      // Update the first one to be global
      await this.db.from(this.tableName).where('id', first.id).update({ user_id: null })
      
      if (aiAlerts.length > 1) {
        const others = aiAlerts.slice(1).map(a => a.id)
        // Redirect incidents to the global alert
        await this.db.from('incidents').whereIn('alert_id', others).update({ alert_id: first.id })
        // Delete the duplicate alerts
        await this.db.from(this.tableName).whereIn('id', others).delete()
      }
    }

    // 3. Add new unique index that supports NULL user_id using IFNULL
    // Using raw SQL because Lucid schema builder doesn't support expressions in unique constraints easily
    await this.db.rawQuery(`
      ALTER TABLE ${this.tableName} 
      ADD UNIQUE alerts_unique_rule_idx ((IFNULL(user_id, 0)), metric_type, identifier, operator, threshold, severity)
    `)
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['user_id', 'metric_type', 'identifier', 'operator', 'threshold', 'severity'], 'alerts_unique_rule_idx')
      
      // Re-add the old simple index (it will fail if user_id is still NULL and there are duplicates, 
      // but down is usually just for completeness)
      table.unique(['user_id', 'metric_type', 'identifier', 'operator', 'threshold', 'severity'], {
        indexName: 'alerts_unique_rule_idx'
      })
    })
  }
}

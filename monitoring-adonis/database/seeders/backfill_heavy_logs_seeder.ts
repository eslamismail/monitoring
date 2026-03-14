import { BaseSeeder } from '@adonisjs/lucid/seeders'
import Alert from '#models/alert'
import Incident from '#models/incident'
import IncidentLog from '#models/incident_log'
import { AlertOperator } from '../../app/enums/alert_enums.js'
import { IncidentStatus } from '../../app/enums/incident_status.js'

export default class extends BaseSeeder {
  public async run() {
    console.log('--- Backfilling Heavy Logs ---')

    // 1. Ensure the AI Anomaly alert exists
    const aiAlert = await Alert.firstOrCreate(
      { name: 'AI Anomaly Detection' },
      {
        name: 'AI Anomaly Detection',
        metric_type: 'ai_anomaly',
        operator: AlertOperator.GT,
        threshold: 0.85,
        severity: 'critical' as any,
        is_active: true,
      }
    )

    console.log(`Using AI Alert ID: ${aiAlert.id}`)

    // 2. Find all IncidentLogs of type 'heavy_log' that don't have a corresponding incident
    // Note: Since we don't have a direct link yet, we'll check if any incident exists for the device at that exact time
    // But for simplicity, we'll just migrate ALL existing heavy logs that haven't been migrated.
    // We can use a message prefix to avoid duplication if we run it twice.

    const logs = await IncidentLog.query().where('type', 'heavy_log')
    console.log(`Found ${logs.length} historical heavy logs to check.`)

    let createdCount = 0
    for (const log of logs) {
      // Check if we already have an incident for this log (based on triggered_at and device)
      const existing = await Incident.query()
        .where('device_id', log.device_id)
        .where('alert_id', aiAlert.id)
        .where('triggered_at', log.created_at.toSQL()!)
        .first()

      if (!existing) {
        await Incident.create({
          alert_id: aiAlert.id,
          device_id: log.device_id,
          status: IncidentStatus.RESOLVED,
          severity: 'critical',
          message: `AI Anomaly Detected: Forensic data recovered (Historical)`,
          triggered_value: 1.0,
          triggered_at: log.created_at,
          resolved_at: log.created_at,
        })
        createdCount++
      }
    }

    console.log(`Created ${createdCount} new formal incidents from historical logs.`)
    console.log('--- Done ---')
  }
}

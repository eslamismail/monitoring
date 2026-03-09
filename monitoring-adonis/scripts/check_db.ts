import { DateTime } from 'luxon'
import Alert from '#models/alert'
import Incident from '#models/incident'
import db from '@adonisjs/lucid/services/db'

export default class CheckDb {
  public async run() {
    console.log('--- Checking Alerts ---')
    const alerts = await Alert.query().where('metric_type', 'ai_anomaly')
    console.log(`Found ${alerts.length} AI Anomaly alerts.`)
    for (const a of alerts) {
      console.log(`Alert ID: ${a.id}, Name: ${a.name}, Metric Type: ${a.metricType}`)
    }

    console.log('\n--- Checking Incidents (Filtered by metric_type) ---')
    const aiIncidentIds = await db.from('alerts').where('metric_type', 'ai_anomaly').select('id')

    const alertIds = aiIncidentIds.map((a) => a.id)
    if (alertIds.length > 0) {
      const incidentsCount = await Incident.query()
        .whereIn('alert_id', alertIds)
        .count('* as total')
      console.log(`Found ${incidentsCount[0].$extras.total} AI Anomaly incidents.`)
    } else {
      console.log('No AI Anomaly alerts found, so no incidents can be linked.')
    }

    console.log('\n--- Checking IncidentLogs (Heavy Logs) ---')
    const { default: IncidentLog } = await import('#models/incident_log')
    const logsCount = await IncidentLog.query().where('type', 'heavy_log').count('* as total')
    console.log(`Found ${logsCount[0].$extras.total} Heavy Logs in IncidentLog table.`)

    console.log('\n--- Done ---\n')
  }
}

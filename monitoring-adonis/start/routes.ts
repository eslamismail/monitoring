/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/
import { MetricType } from '../app/enums/metric_type.js'

import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { normalizeMetricValue } from '../app/services/ml/ml_helpers.js'
import { DateTime } from 'luxon'

router.get('test', async () => {
  const metrics = await db
    .from('metrics')
    .select('collected_at', 'metric_type', 'value', 'metadata')
    .where('device_id', 24)
    .whereIn('metric_type', [
      MetricType.CPU,
      MetricType.MEMORY,
      MetricType.DISK,
      MetricType.PROCESS_STATS,
      MetricType.NETWORK_IN,
      MetricType.NETWORK_OUT,
    ])
    .orderBy('collected_at', 'asc')

  return metrics.map((row) => {
    // Handle JSON parsing if the driver doesn't do it automatically
    const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata
    const processedValue = normalizeMetricValue(row.metric_type, row.value, metadata)

    return {
      collectedAt:
        row.collected_at instanceof Date ? DateTime.fromJSDate(row.collected_at) : row.collected_at,
      metricType: row.metric_type,
      value: processedValue,
      metadata: metadata || {},
    }
  })
  // return Device.query()
})
router.get('/', async () => {
  return {
    name: 'SNMP Monitoring API',
    version: '1.0.0',
    status: 'online',
  }
})

/**
 * Import modular route files
 */
import './routes/auth.js'
import './routes/dashboard.js'
import './routes/devices.js'
import './routes/device_groups.js'
import './routes/alerts.js'
import './routes/incidents.js'
import './routes/settings.js'
import './routes/users.js'
import './routes/internal.js'

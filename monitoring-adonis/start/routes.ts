/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import { MetricType } from '../app/enums/metric_type.js'
import Metric from '#models/metric'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

router.get('/', async () => {
  return {
    name: 'MonitorApp API',
    version: '1.0.0',
    status: 'online',
  }
})

router.get('test', async () => {
  const { default: Device } = await import('#models/device')
  const { default: fs } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { default: app } = await import('@adonisjs/core/services/app')
  const { fileURLToPath } = await import('node:url')

  // 1. Find busiest device
  const busiestDeviceMetric = await Metric.query()
    .where('metric_type', MetricType.CPU)
    .where('collected_at', '>=', DateTime.now().minus({ minutes: 30 }).toSQL()!)
    .groupBy('device_id')
    .select('device_id')
    .select(db.raw('AVG(CAST(value AS DECIMAL(10,2))) as avg_load'))
    .orderBy('avg_load', 'desc')
    .first()

  if (!busiestDeviceMetric) return { message: 'No active device found' }
  const device = await Device.query()
    .where('id', busiestDeviceMetric.device_id)
    .preload('spec')
    .firstOrFail()

  // 2. Aggregate metrics into 5-minute intervals (Replicating ML Service logic)
  const cutoff = DateTime.now().minus({ days: 30 }).toSQL()
  const metrics = await Metric.query()
    .select('metric_type')
    .select(db.raw('AVG(CAST(value AS DECIMAL(15,4))) as avg_value'))
    .select(
      db.raw('FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(collected_at) / 300) * 300) as interval_start')
    )
    .where('device_id', device.id)
    .andWhere('collected_at', '>=', cutoff!)
    .whereIn('metric_type', [
      MetricType.CPU,
      MetricType.MEMORY,
      MetricType.DISK,
      MetricType.PROCESS_STATS,
      MetricType.NETWORK_IN,
      MetricType.NETWORK_OUT,
      MetricType.ACTIVE_USERS,
    ])
    .groupBy('metric_type', 'interval_start')
    .orderBy('interval_start', 'asc')

  const rawMetrics = metrics.map((row) => {
    const start = row.$extras.interval_start
    const collectedAt =
      start instanceof Date ? start.toISOString() : String(start).replace(' ', 'T')
    return {
      collected_at: collectedAt,
      metric_type: row.metric_type,
      value: Number(row.$extras.avg_value || 0),
      metadata: {},
    }
  })

  // 3. Get latest metrics snapshot (for /predict endpoint)
  const latestMetricRows = await Metric.query()
    .where('device_id', device.id)
    .whereIn('id', (qb) => {
      qb.from('metrics')
        .select(db.raw('MAX(id)'))
        .where('device_id', device.id)
        .groupBy('metric_type', 'identifier')
    })

  const latestMetrics: Record<string, any> = {}
  for (const m of latestMetricRows) {
    latestMetrics[m.metric_type] = {
      value: Number(m.value),
      unit: m.unit,
      collected_at: m.collected_at.toMillis(),
    }
  }

  // 4. Construct the COMPREHENSIVE payload (Train + Predict inputs)
  const payload = {
    specs: {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
    },
    // Used for /train/{id} (as raw_metrics) OR /predict/{id} (as history_metrics)
    raw_metrics: rawMetrics,
    history_metrics: rawMetrics,
    latest_metrics: latestMetrics,
    throttle_delay_ms: 0,
  }

  const rootPath = join(fileURLToPath(app.appRoot), '..', 'simple.json')
  await fs.writeFile(rootPath, JSON.stringify(payload, null, 2))

  return {
    success: true,
    message: `Comprehensive ML payload for ${device.name} saved to ${rootPath}`,
    stats: {
      history_points: rawMetrics.length,
      latest_metrics_types: Object.keys(latestMetrics),
    },
    postman_endpoints: [
      `POST http://127.0.0.1:5001/train/${device.id}`,
      `POST http://127.0.0.1:5001/predict/${device.id}`,
    ],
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
import './routes/docker.js'

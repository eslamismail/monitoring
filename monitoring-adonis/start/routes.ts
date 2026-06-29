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
import Device from '#models/device'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'
import { fileURLToPath } from 'node:url'

router.get('/', async () => {
  return {
    name: 'Monitor App API',
    version: '1.0.0',
    status: 'online',
  }
})

router.get('test', async ({ response, request }) => {
  // 1. Find busiest device (CPU load in last 30 mins)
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

  // 2. Aggregate metrics into 5-minute intervals (last 30 days)
  const metrics = await Metric.query()
    .select('metric_type', 'interval_start')
    .select(db.raw('AVG(CAST(value AS DECIMAL(15,4))) as avg_value'))
    .where('device_id', device.id)
    .where('collected_at', '>=', DateTime.now().minus({ days: 30 }).toSQL()!)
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

  const rawMetrics = metrics.map((row) => ({
    collected_at:
      row.$extras.interval_start instanceof Date
        ? row.$extras.interval_start.toISOString()
        : String(row.$extras.interval_start).replace(' ', 'T'),
    metric_type: row.metric_type,
    value: Number(row.$extras.avg_value || 0),
    metadata: {},
  }))

  // 3. Get latest metrics snapshot
  const latestMetricRows = await Metric.query()
    .where('device_id', device.id)
    .whereIn('id', (qb) => {
      qb.from('metrics')
        .select(db.raw('MAX(id)'))
        .where('device_id', device.id)
        .groupBy('metric_type', 'identifier')
    })

  const latestMetrics = latestMetricRows.reduce(
    (acc, m) => {
      acc[m.metric_type] = {
        value: Number(m.value),
        unit: m.unit,
        collected_at: m.collected_at.toMillis(),
      }
      return acc
    },
    {} as Record<string, any>
  )

  // 4. Construct payload
  const payload = {
    specs: {
      cpu_cores: Number(device.spec?.cpu_cores) || 4,
      ram_total_gb: Number(device.spec?.ram_total_gb) || 8,
      storage_total_gb: Number(device.spec?.storage_total_gb) || 50,
    },
    raw_metrics: rawMetrics,
    history_metrics: rawMetrics,
    latest_metrics: latestMetrics,
    throttle_delay_ms: 0,
  }

  // 5. Save to file
  const rootPath = join(fileURLToPath(app.appRoot), '..', 'simple.json')
  await fs.writeFile(rootPath, JSON.stringify(payload, null, 2))

  // If download param is present, serve the file directly
  if (request.input('download')) {
    return response.attachment(rootPath, 'simple.json')
  }

  return {
    success: true,
    message: `Comprehensive ML payload for ${device.name} saved and ready.`,
    stats: {
      device: device.name,
      history_points: rawMetrics.length,
      latest_metrics_types: Object.keys(latestMetrics),
    },
    payload: payload,
    postman_endpoints: {
      train: `POST http://127.0.0.1:5001/train/${device.id}`,
      predict: `POST http://127.0.0.1:5001/predict/${device.id}`,
      download: `${request.completeUrl()}?download=true`,
    },
  }
})

/**
 * Import modular route files
 */
import './routes/auth.js'
import './routes/dashboard.js'
import './routes/devices.js'
import './routes/alerts.js'
import './routes/incidents.js'
import './routes/settings.js'
import './routes/users.js'
import './routes/internal.js'
import './routes/docker.js'
import './routes/webservers.js'
import './routes/tools.js'
import './routes/subscriptions.js'
import './routes/tickets.js'


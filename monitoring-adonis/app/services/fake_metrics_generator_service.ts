import { upsertLatestMetrics } from '#services/metric_latest_service'
import { upsertRollups } from '#services/metric_rollup_service'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import Device from '#models/device'
import { MetricType } from '../enums/metric_type.js'
import logger from '@adonisjs/core/services/logger'

export interface SeedMetricsOptions {
  deviceId?: number
  days?: number
  intervalSeconds?: number
  clearExisting?: boolean
  onProgress?: (message: string) => void
}

export default class FakeMetricsGeneratorService {
  /**
   * Seed fake metrics for a device for a given number of days.
   */
  async seedMetrics(options: SeedMetricsOptions = {}) {
    const targetDeviceId = options.deviceId ?? 12
    const days = options.days ?? 30
    const log = options.onProgress ?? ((msg: string) => logger.info(msg))

    log(`Fetching or creating device with ID ${targetDeviceId}...`)

    let device = await Device.query()
      .where('id', targetDeviceId)
      .preload('spec')
      .preload('custom_oids')
      .preload('databases')
      .first()

    if (!device) {
      log(`Device #${targetDeviceId} not found. Auto-creating device #${targetDeviceId}...`)
      device = await Device.create({
        id: targetDeviceId,
        name: `Device #${targetDeviceId} (Seeded)`,
        connection_type: 'snmp',
        polling_interval: 300,
        status: 'online' as any,
        sys_name: `srv-${targetDeviceId}-seeded`,
        sys_descr: 'Linux Ubuntu 22.04 LTS (x86_64)',
      })

      await device.related('spec').create({
        cpu_cores: 8,
        ram_total_gb: 16,
        storage_total_gb: 500,
        os_name: 'Linux',
        os_version: '22.04',
      })

      await device.load('spec')
      await device.load('custom_oids')
      await device.load('databases')
    }

    const pollingInterval =
      options.intervalSeconds && options.intervalSeconds > 0
        ? options.intervalSeconds
        : device.polling_interval && device.polling_interval > 0
          ? device.polling_interval
          : 300

    if (options.clearExisting) {
      log(`Clearing existing metrics for device #${device.id}...`)
      await db.from('metrics').where('device_id', device.id).delete()
      await db.from('metrics_rollups').where('device_id', device.id).delete()
    }

    const ramTotalGb = Number(device.spec?.ram_total_gb || 16) || 16
    const storageTotalGb = Number(device.spec?.storage_total_gb || 500) || 500
    const customOids = device.custom_oids || []
    const databases = device.databases || []

    const now = DateTime.now().toUTC()
    const start = now.minus({ days })
    const totalSeconds = Math.floor(now.diff(start, 'seconds').seconds)
    const stepsCount = Math.floor(totalSeconds / pollingInterval)

    log(
      `Generating fake metrics for device #${device.id} (${device.name}): ` +
        `${days} days history, polling interval ${pollingInterval}s (~${stepsCount} polling points)...`
    )

    let totalInserted = 0
    let metricsBuffer: any[] = []
    const CHUNK_SIZE = 2500

    let baseUptime = 500000

    for (let i = 0; i <= stepsCount; i++) {
      const collectedAt = start.plus({ seconds: i * pollingInterval })
      const hourOfDay = collectedAt.hour
      const dayOfWeek = collectedAt.weekday // 1 (Mon) to 7 (Sun)

      // Activity curve: peak during workday hours (8-18), lower at night/weekends
      const isWorkHour = hourOfDay >= 8 && hourOfDay <= 18
      const isWeekend = dayOfWeek >= 6
      const activityFactor = (isWorkHour ? 1.3 : 0.7) * (isWeekend ? 0.6 : 1.0)

      // 1. CPU
      const cpuSine = Math.sin(i / 12) * 5
      const cpuNoise = (Math.random() - 0.5) * 8
      let cpuVal = 20 + 20 * activityFactor + cpuSine + cpuNoise
      if (Math.random() < 0.03) {
        cpuVal += 25 + Math.random() * 20 // occasional load spike
      }
      cpuVal = Math.min(98, Math.max(4, Math.round(cpuVal * 10) / 10))

      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.CPU,
        value: cpuVal,
        unit: '%',
        identifier: null,
        metadata: null,
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      // 2. Memory
      const memTrend = (i / stepsCount) * 10 // subtle memory increase over time
      const memSine = Math.sin(i / 40) * 4
      const memNoise = (Math.random() - 0.5) * 4
      let memVal = 45 + 15 * activityFactor + memTrend + memSine + memNoise
      memVal = Math.min(95, Math.max(15, Math.round(memVal * 10) / 10))

      const totalRamBytes = Math.round(ramTotalGb * 1024 * 1024 * 1024)
      const usedRamBytes = Math.round(totalRamBytes * (memVal / 100))
      const freeRamBytes = totalRamBytes - usedRamBytes

      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.MEMORY,
        value: memVal,
        unit: '%',
        identifier: null,
        metadata: JSON.stringify({
          total: totalRamBytes,
          used: usedRamBytes,
          free: freeRamBytes,
        }),
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      // 3. Disk
      const diskVal = Math.min(
        95,
        Math.round((48 + (i / stepsCount) * 6 + (Math.random() - 0.5) * 0.2) * 10) / 10
      )
      const usedStorageGb = Math.round(storageTotalGb * (diskVal / 100) * 10) / 10

      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.DISK,
        value: diskVal,
        unit: '%',
        identifier: '/',
        metadata: JSON.stringify({
          path: '/',
          total_gb: storageTotalGb,
          used_gb: usedStorageGb,
        }),
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      // 4. Network In & Out
      const netInVal = Math.round(
        (80_000 + 400_000 * activityFactor + Math.random() * 150_000) * (pollingInterval / 60)
      )
      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.NETWORK_IN,
        value: netInVal,
        unit: 'bytes',
        identifier: 'eth0',
        metadata: JSON.stringify({ status: 'up' }),
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      const netOutVal = Math.round(
        (60_000 + 600_000 * activityFactor + Math.random() * 200_000) * (pollingInterval / 60)
      )
      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.NETWORK_OUT,
        value: netOutVal,
        unit: 'bytes',
        identifier: 'eth0',
        metadata: JSON.stringify({ status: 'up' }),
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      // 5. Uptime & Offline
      baseUptime += pollingInterval
      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.UPTIME,
        value: baseUptime,
        unit: 'seconds',
        identifier: null,
        metadata: null,
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      metricsBuffer.push({
        device_id: device.id,
        metric_type: MetricType.OFFLINE,
        value: 0,
        unit: '',
        identifier: null,
        metadata: null,
        collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
      })

      // 6. Custom OIDs
      for (const custom of customOids) {
        const customVal = Math.round((20 + 30 * activityFactor + Math.random() * 10) * 10) / 10
        metricsBuffer.push({
          device_id: device.id,
          metric_type: MetricType.CUSTOM,
          value: customVal,
          unit: custom.unit || '',
          identifier: custom.name,
          metadata: null,
          collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
        })
      }

      // 7. Databases (if db_monitor enabled or active DBs exist)
      if (device.db_monitor || databases.length > 0) {
        const activeDBs = databases.filter((d: any) => d.is_active)
        const targetDBs = activeDBs.length > 0 ? activeDBs : [{ label: 'default_db' }]
        for (const dbConfig of targetDBs) {
          const prefix = (dbConfig.label || 'db')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '')

          const activeConn = Math.round(5 + 25 * activityFactor + Math.random() * 5)
          metricsBuffer.push({
            device_id: device.id,
            metric_type: MetricType.DATABASE,
            value: activeConn,
            unit: 'connections',
            identifier: `${prefix}:active_connections`,
            metadata: JSON.stringify({ db_label: dbConfig.label }),
            collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
          })

          const qps = Math.round(40 + 300 * activityFactor + Math.random() * 50)
          metricsBuffer.push({
            device_id: device.id,
            metric_type: MetricType.DATABASE,
            value: qps,
            unit: 'qps',
            identifier: `${prefix}:queries_per_sec`,
            metadata: JSON.stringify({ db_label: dbConfig.label }),
            collected_at: collectedAt.toFormat('yyyy-MM-dd HH:mm:ss'),
          })
        }
      }

      // Flush buffer if CHUNK_SIZE reached
      if (metricsBuffer.length >= CHUNK_SIZE) {
        await db.table('metrics').multiInsert(metricsBuffer)
        await upsertLatestMetrics(metricsBuffer)
        await upsertRollups(metricsBuffer)
        totalInserted += metricsBuffer.length
        metricsBuffer = []
      }
    }

    // Flush any remaining metrics in buffer
    if (metricsBuffer.length > 0) {
      await db.table('metrics').multiInsert(metricsBuffer)
        await upsertLatestMetrics(metricsBuffer)
        await upsertRollups(metricsBuffer)
      totalInserted += metricsBuffer.length
      metricsBuffer = []
    }

    // Update device status and polling timestamp
    device.status = 'online' as any
    device.last_polled_at = now
    device.last_successful_poll_at = now
    await device.save()

    log(`Successfully seeded ${totalInserted} fake metric records for device #${device.id}!`)
    return { deviceId: device.id, totalInserted }
  }
}

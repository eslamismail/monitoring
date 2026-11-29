import { inject } from '@adonisjs/core'
import { IncidentStatus } from '../enums/incident_status.js'
import db from '@adonisjs/lucid/services/db'
import SettingsService from '#services/settings_service'
import MetricCacheService from '#services/metric_cache_service'
import { DateTime } from 'luxon'

@inject()
export default class DashboardService {
  constructor(
    private settingsService: SettingsService,
    private metricCacheService: MetricCacheService
  ) {}
  async getStats(userId?: number | null) {
    try {
      const qb = db.from('devices')
      if (userId) {
        qb.where('user_id', userId)
      }
      const row = await qb
        .select(db.raw('COUNT(*) as total'))
        .select(db.raw("SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online"))
        .select(db.raw("SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) as offline"))
        .select(db.raw("SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END) as warning"))
        .select(db.raw("SUM(CASE WHEN status = 'critical' THEN 1 ELSE 0 END) as critical"))
        .first()

      const { default: IncidentModel } = await import('#models/incident')
      const activeIncidentsQuery = IncidentModel.query().whereNull('parent_id')
      if (userId) {
        activeIncidentsQuery.where('user_id', userId)
      }
      const activeIncidents = await activeIncidentsQuery
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .count('* as total')
      const activeIncidentsTotal =
        activeIncidents.length > 0 ? Number(activeIncidents[0].$extras.total || 0) : 0

      const recentIncidentsQuery = IncidentModel.query().whereNull('parent_id')
      if (userId) {
        recentIncidentsQuery.where('user_id', userId)
      }
      const recentIncidents = await recentIncidentsQuery
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .preload('alert')
        .preload('device')
        .orderBy('triggered_at', 'desc')
        .limit(10)

      const deviceRows = await db
        .from('devices')
        .select('id')
        .if(userId, (q) => q.where('user_id', userId!))
      const deviceIds = deviceRows.map((d: any) => d.id)

      let avgCpu = 0
      let avgMemory = 0
      let avgDisk = 0
      let avgActiveUsers = 0

      let cachedCpuSum = 0
      let cachedCpuCount = 0
      let cachedMemSum = 0
      let cachedMemCount = 0
      let cachedDiskSum = 0
      let cachedDiskCount = 0
      let cachedUsersSum = 0
      let cachedUsersCount = 0

      for (const devId of deviceIds) {
        const latest = this.metricCacheService.getLatest(devId)
        if (latest) {
          if (latest.cpu?.value !== undefined && !Number.isNaN(Number(latest.cpu.value))) {
            cachedCpuSum += Number(latest.cpu.value)
            cachedCpuCount++
          }
          if (latest.memory?.value !== undefined && !Number.isNaN(Number(latest.memory.value))) {
            cachedMemSum += Number(latest.memory.value)
            cachedMemCount++
          }
          if (
            latest.active_users?.value !== undefined &&
            !Number.isNaN(Number(latest.active_users.value))
          ) {
            cachedUsersSum += Number(latest.active_users.value)
            cachedUsersCount++
          }
          if (latest.disk) {
            const diskVals = Object.values(latest.disk)
              .map((d: any) => Number(d?.value))
              .filter((v) => !Number.isNaN(v))
            if (diskVals.length > 0) {
              cachedDiskSum += diskVals.reduce((a, b) => a + b, 0) / diskVals.length
              cachedDiskCount++
            }
          }
        }
      }

      if (cachedCpuCount > 0 || cachedMemCount > 0) {
        avgCpu = cachedCpuCount > 0 ? cachedCpuSum / cachedCpuCount : 0
        avgMemory = cachedMemCount > 0 ? cachedMemSum / cachedMemCount : 0
        avgDisk = cachedDiskCount > 0 ? cachedDiskSum / cachedDiskCount : 0
        avgActiveUsers = cachedUsersCount > 0 ? cachedUsersSum / cachedUsersCount : 0
      } else if (deviceIds.length > 0) {
        const latestMetricIds = await db
          .from('metrics')
          .whereIn('device_id', deviceIds)
          .whereIn('metric_type', ['cpu', 'memory', 'disk', 'active_users'])
          .where('collected_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
          .groupBy('device_id', 'metric_type')
          .select(db.raw('MAX(id) as max_id'))

        if (latestMetricIds.length > 0) {
          const averages = await db
            .from('metrics')
            .whereIn(
              'id',
              latestMetricIds.map((r: any) => r.max_id)
            )
            .select('metric_type')
            .select(db.raw('AVG(value) as avg_value'))
            .groupBy('metric_type')

          for (const avgRow of averages) {
            if (avgRow.metric_type === 'cpu') avgCpu = Number(avgRow.avg_value)
            if (avgRow.metric_type === 'memory') avgMemory = Number(avgRow.avg_value)
            if (avgRow.metric_type === 'disk') avgDisk = Number(avgRow.avg_value)
            if (avgRow.metric_type === 'active_users') avgActiveUsers = Number(avgRow.avg_value)
          }
        }
      }

      let dataRange = null
      if (deviceIds.length > 0) {
        // Per-device MIN/MAX is a loose index scan on (device_id, collected_at): 2 index dives
        // per device instead of scanning every metric row of every device.
        dataRange = await db
          .from(
            db
              .from('metrics')
              .whereIn('device_id', deviceIds)
              .groupBy('device_id')
              .select(db.raw('MIN(collected_at) as s'), db.raw('MAX(collected_at) as e'))
              .as('per_device')
          )
          .select(db.raw('MIN(s) as start'), db.raw('MAX(e) as end'))
          .first()
      }

      return {
        devices: {
          total: Number(row.total),
          online: Number(row.online ?? 0),
          offline: Number(row.offline ?? 0),
          warning: Number(row.warning ?? 0),
          critical: Number(row.critical ?? 0),
        },
        active_incidents: activeIncidentsTotal,
        recent_incidents: recentIncidents,
        cpu: avgCpu,
        memory: avgMemory,
        disk: avgDisk,
        active_users: avgActiveUsers,
        data_range: {
          start: dataRange?.start || null,
          end: dataRange?.end || null,
        },
      }
    } catch (e) {
      console.error('DASHBOARD STATS ERROR:', e)
      throw e
    }
  }

  async getDevicesWithLatestMetrics(userId?: number | null) {
    const { default: DeviceModel } = await import('#models/device')
    const devicesQuery = DeviceModel.query()
    if (userId) {
      devicesQuery.where('user_id', userId)
    }
    const devices = await devicesQuery
      .select('*')
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'open')
          .as('open_incidents_count')
      )
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'acknowledged')
          .as('acknowledged_incidents_count')
      )
      .preload('spec')
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)

    const metricsMap: Record<number, any[]> = {}
    const missingDeviceIds: number[] = []

    for (const d of devices) {
      const cached = this.metricCacheService.getLatest(d.id)
      if (cached && Object.keys(cached).length > 0) {
        const list: any[] = []
        for (const [type, data] of Object.entries(cached)) {
          if (
            (type === 'disk' ||
              type === 'custom' ||
              type === 'database' ||
              type.startsWith('network')) &&
            typeof data === 'object' &&
            data !== null
          ) {
            for (const [idfr, val] of Object.entries(data as Record<string, any>)) {
              list.push({
                device_id: d.id,
                metric_type: type,
                value: (val as any).value,
                unit: (val as any).unit,
                identifier: idfr,
                collected_at: (val as any).collected_at,
              })
            }
          } else if (data && typeof data === 'object') {
            list.push({
              device_id: d.id,
              metric_type: type,
              value: (data as any).value,
              unit: (data as any).unit,
              identifier: null,
              collected_at: (data as any).collected_at,
            })
          }
        }
        metricsMap[d.id] = list
      } else {
        missingDeviceIds.push(d.id)
      }
    }

    if (missingDeviceIds.length > 0) {
      const latestMetricIds = await db
        .from('metrics')
        .whereIn('device_id', missingDeviceIds)
        .where('collected_at', '>=', oneHourAgo)
        .groupBy('device_id', 'metric_type', 'identifier')
        .select(db.raw('MAX(id) as max_id'))

      if (latestMetricIds.length > 0) {
        const dbMetrics = await db
          .from('metrics')
          .whereIn(
            'id',
            latestMetricIds.map((r: any) => r.max_id)
          )
          .select('device_id', 'metric_type', 'value', 'unit', 'identifier', 'collected_at')

        for (const m of dbMetrics) {
          if (!metricsMap[m.device_id]) metricsMap[m.device_id] = []
          metricsMap[m.device_id].push(m)
        }
      }
    }

    return devices.map((device) => ({
      device,
      latest_metrics: metricsMap[device.id] || [],
    }))
  }

  async getChartData(userId?: number | null) {
    try {
      // Read chart_time_window from settings (default 60 seconds)
      const chartTimeWindow = await this.settingsService.get<number>('chart_time_window', 60)
      const since = new Date(Date.now() - chartTimeWindow * 1000)

      const deviceRows = await db
        .from('devices')
        .select('id')
        .if(userId, (q) => q.where('user_id', userId!))
      const deviceIds = deviceRows.map((d: any) => d.id)

      if (deviceIds.length === 0) return []

      // 1. Try to aggregate from recent in-memory cache first
      const sinceDateTime = DateTime.fromJSDate(since)
      const cachedPoints: { metric_type: string; collected_at: string; value: number }[] = []

      for (const devId of deviceIds) {
        const recent = this.metricCacheService.getRecent(devId, sinceDateTime)
        for (const m of recent) {
          const type = m.metric_type as string
          if (['cpu', 'memory', 'disk', 'active_users'].includes(type)) {
            const dt =
              m.collected_at instanceof DateTime
                ? m.collected_at
                : DateTime.fromISO(m.collected_at as any)
            cachedPoints.push({
              metric_type: type,
              collected_at: dt.toFormat("yyyy-MM-dd'T'HH:mm:ss.000'Z'"),
              value: Number(m.value),
            })
          }
        }
      }

      if (cachedPoints.length > 0) {
        const grouped: Record<string, { sum: number; count: number }> = {}
        for (const p of cachedPoints) {
          const key = `${p.metric_type}|${p.collected_at}`
          if (!grouped[key]) grouped[key] = { sum: 0, count: 0 }
          grouped[key].sum += p.value
          grouped[key].count++
        }
        const cachedRows = Object.entries(grouped).map(([key, data]) => {
          const [metric_type, collected_at] = key.split('|')
          return {
            metric_type,
            collected_at,
            avg_value: data.sum / data.count,
          }
        })
        cachedRows.sort((a, b) => (a.collected_at > b.collected_at ? 1 : -1))
        return cachedRows
      }

      // 2. Fallback to database query if cache has no points
      const rows = await db
        .from('metrics')
        .select('metric_type')
        .select(db.raw("DATE_FORMAT(collected_at, '%Y-%m-%dT%H:%i:%s.000Z') as collected_at"))
        .select(db.raw('AVG(value) as avg_value'))
        .whereIn('device_id', deviceIds)
        .whereIn('metric_type', ['cpu', 'memory', 'disk', 'active_users'])
        .andWhere('collected_at', '>=', since)
        .groupBy('metric_type')
        .groupByRaw("DATE_FORMAT(collected_at, '%Y-%m-%dT%H:%i:%s.000Z')")
        .orderBy('collected_at', 'asc')

      return rows
    } catch (e) {
      console.error('DASHBOARD CHART FATAL ERROR:', e)
      throw e
    }
  }

  /**
   * Lightweight snapshot for WebSocket pushes — devices, incidents, and averages.
   */
  async getLiveSnapshot(userId?: number | null) {
    const { default: DeviceModel } = await import('#models/device')
    const devicesQuery = DeviceModel.query()
    if (userId) {
      devicesQuery.where('user_id', userId)
    }
    const devices = await devicesQuery
      .select('*')
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'open')
          .as('open_incidents_count')
      )
      .select(
        db
          .from('incidents')
          .count('*')
          .whereRaw('device_id = devices.id')
          .whereNull('parent_id')
          .andWhere('status', 'acknowledged')
          .as('acknowledged_incidents_count')
      )
      .preload('spec')

    const deviceIds = devices.map((d) => d.id)

    let latestUptimeMetrics: any[] = []
    if (deviceIds.length > 0) {
      const latestUptimeIds = await db
        .from('metrics')
        .where('metric_type', 'uptime')
        .whereIn('device_id', deviceIds)
        .where('collected_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
        .groupBy('device_id')
        .select(db.raw('MAX(id) as max_id'))

      if (latestUptimeIds.length > 0) {
        latestUptimeMetrics = await db
          .from('metrics')
          .whereIn(
            'id',
            latestUptimeIds.map((r: any) => r.max_id)
          )
          .select('device_id', 'value', 'collected_at')
      }
    }

    const uptimeMap: Record<number, { value: number; collected_at: string }> = {}
    for (const m of latestUptimeMetrics) {
      uptimeMap[m.device_id] = {
        value: Number(m.value),
        collected_at:
          m.collected_at && typeof m.collected_at.toISO === 'function'
            ? m.collected_at.toISO()!
            : m.collected_at
              ? new Date(m.collected_at as any).toISOString()
              : '',
      }
    }

    const deviceList = devices.map((d) => ({
      id: d.id,
      name: d.name,
      status: d.status,
      ip_address: d.ip_address,
      sys_name: d.sys_name,
      sys_descr: d.sys_descr,
      last_polled_at: d.last_polled_at?.toISO() ?? null,
      uptime: uptimeMap[d.id] || null,
      spec: d.spec ? d.spec.toJSON() : null,
      open_incidents_count: Number(d.$extras.open_incidents_count || 0),
      acknowledged_incidents_count: Number(d.$extras.acknowledged_incidents_count || 0),
      latest_prediction: d.latest_prediction,
    }))

    // Recent open incidents (top 10)
    const { default: IncidentModel } = await import('#models/incident')
    const incidentsQuery = IncidentModel.query().whereNull('parent_id')
    if (userId) {
      incidentsQuery.where('user_id', userId)
    }
    const incidents = await incidentsQuery
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .preload('device')
      .orderBy('triggered_at', 'desc')
      .limit(10)
    const incidentList = incidents.map((i) => ({
      id: i.id,
      device_name: i.device?.name ?? 'Unknown',
      message: i.message,
      severity: i.severity,
      status: i.status,
      triggered_at: i.triggered_at?.toISO() ?? null,
    }))

    return { devices: deviceList, incidents: incidentList }
  }
}

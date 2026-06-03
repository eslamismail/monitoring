import { inject } from '@adonisjs/core'
import { IncidentStatus } from '../enums/incident_status.js'
import db from '@adonisjs/lucid/services/db'
import SettingsService from '#services/settings_service'

@inject()
export default class DashboardService {
  constructor(private settingsService: SettingsService) {}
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

      let averages: any[] = []
      if (deviceIds.length > 0) {
        const latestMetricIds = await db
          .from('metrics')
          .whereIn('device_id', deviceIds)
          .whereIn('metric_type', ['cpu', 'memory', 'disk', 'active_users'])
          .where('collected_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
          .groupBy('device_id', 'metric_type')
          .select(db.raw('MAX(id) as max_id'))

        if (latestMetricIds.length > 0) {
          averages = await db
            .from('metrics')
            .whereIn(
              'id',
              latestMetricIds.map((r: any) => r.max_id)
            )
            .select('metric_type')
            .select(db.raw('AVG(value) as avg_value'))
            .groupBy('metric_type')
        }
      }

      let avgCpu = 0
      let avgMemory = 0
      let avgDisk = 0
      let avgActiveUsers = 0

      for (const avgRow of averages) {
        if (avgRow.metric_type === 'cpu') avgCpu = Number(avgRow.avg_value)
        if (avgRow.metric_type === 'memory') avgMemory = Number(avgRow.avg_value)
        if (avgRow.metric_type === 'disk') avgDisk = Number(avgRow.avg_value)
        if (avgRow.metric_type === 'active_users') avgActiveUsers = Number(avgRow.avg_value)
      }

      let dataRange = null
      if (deviceIds.length > 0) {
        dataRange = await db
          .from('metrics')
          .whereIn('device_id', deviceIds)
          .select(db.raw('MIN(collected_at) as start'))
          .select(db.raw('MAX(collected_at) as end'))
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

    const deviceIds = devices.map((d) => d.id)

    let allLatestMetrics: any[] = []
    if (deviceIds.length > 0) {
      const latestMetricIds = await db
        .from('metrics')
        .whereIn('device_id', deviceIds)
        .where('collected_at', '>=', oneHourAgo)
        .groupBy('device_id', 'metric_type', 'identifier')
        .select(db.raw('MAX(id) as max_id'))

      if (latestMetricIds.length > 0) {
        allLatestMetrics = await db
          .from('metrics')
          .whereIn(
            'id',
            latestMetricIds.map((r: any) => r.max_id)
          )
          .select('device_id', 'metric_type', 'value', 'unit', 'identifier', 'collected_at')
      }
    }

    const metricsMap: Record<number, any[]> = {}
    for (const m of allLatestMetrics) {
      if (!metricsMap[m.device_id]) metricsMap[m.device_id] = []
      metricsMap[m.device_id].push(m)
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

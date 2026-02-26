import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import Metric, { MetricType } from '#models/metric'
import Incident, { IncidentStatus } from '#models/incident'
import MetricCollectorFactory from '#services/metric_collector_factory'
import DiskCollector from '#services/collectors/disk_collector'
import NetworkCollector from '#services/collectors/network_collector'
import AlertEngineService from '#services/alert_engine_service'
import SettingsService from '#services/settings_service'
import ws from '#services/ws_service'
import logger from '@adonisjs/core/services/logger'
import pMap from 'p-map'
import db from '@adonisjs/lucid/services/db'

export enum DeviceStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  WARNING = 'warning',
  CRITICAL = 'critical',
  UNKNOWN = 'unknown',
}

@inject()
export default class MetricCollectorService {
  constructor(
    private factory: MetricCollectorFactory,
    protected diskCollector: DiskCollector,
    protected networkCollector: NetworkCollector,
    private alertEngine: AlertEngineService,
    private settingsService: SettingsService
  ) {}

  async collectForDevice(
    device: Device,
    emitDashboard: boolean = true
  ): Promise<{ success: boolean; device_id: number; metrics_count: number }> {
    const metricsData: any[] = []
    const now = DateTime.now()
    let success = true

    try {
      const collectors = this.factory.createForDevice(device)

      for (const collector of collectors) {
        try {
          if (collector instanceof DiskCollector) {
            const disks = await this.diskCollector.collectAll(device)
            for (const d of disks) {
              metricsData.push(
                this.buildMetricData(
                  device,
                  MetricType.DISK,
                  d.value,
                  d.unit,
                  now,
                  d.identifier,
                  d.metadata
                )
              )
            }
          } else if (collector instanceof NetworkCollector) {
            const ifaces = await this.networkCollector.collectAll(device)
            for (const iface of ifaces) {
              metricsData.push(
                this.buildMetricData(
                  device,
                  MetricType.NETWORK_IN,
                  iface.in_octets,
                  'bytes',
                  now,
                  iface.name,
                  { status: iface.status }
                )
              )
              metricsData.push(
                this.buildMetricData(
                  device,
                  MetricType.NETWORK_OUT,
                  iface.out_octets,
                  'bytes',
                  now,
                  iface.name,
                  { status: iface.status }
                )
              )
            }
          } else {
            const result = await collector.collect(device)
            if (result) {
              metricsData.push(
                this.buildMetricData(
                  device,
                  collector.getType() as MetricType,
                  result.value,
                  result.unit,
                  now,
                  result.identifier,
                  result.metadata
                )
              )
            }
          }
        } catch (e: any) {
          console.log(
            `Collector ${collector.getType()} failed for device ${device.id}: ${e.message}`
          )
          logger.debug(
            `Collector ${collector.getType()} failed for device ${device.id}: ${e.message}`
          )
        }
      }

      if (metricsData.length === 0) throw new Error('No metrics collected')

      device.status = DeviceStatus.ONLINE
      device.lastPolledAt = now
      device.lastSuccessfulPollAt = now
      await device.save()
      if (metricsData.length > 0) {
        metricsData.push(this.buildMetricData(device, MetricType.OFFLINE, 0, '', now, undefined))
        const savedMetrics = await Metric.createMany(metricsData)
        await this.alertEngine.evaluateDevice(device, savedMetrics)
      }

      // Emit via WebSocket regardless of new metrics saved (updates lastPolledAt and status)
      if (emitDashboard) {
        const dashboardStats = await this.getDashboardStats()
        await this.emitWs('dashboard', 'dashboard.updated', {
          device_id: device.id,
          device_name: device.name,
          last_polled_at: device.lastPolledAt,
          status: device.status,
          global_stats: dashboardStats,
          updated_at: new Date().toISOString(),
        })
      }

      await this.emitWs(`device.${device.id}`, `device.${device.id}.updated`, {
        device_id: device.id,
        metrics: metricsData,
        status: device.status,
        device_data: {
          sys_name: device.sysName,
          sys_location: device.sysLocation,
          sys_descr: device.sysDescr,
          ip_address: device.ipAddress,
        },
      })
    } catch (e: any) {
      success = false
      logger.error(`Metric collection failed for device ${device.id}: ${e.message}`)
      device.status = DeviceStatus.OFFLINE
      device.lastPolledAt = now
      await device.save()

      // Trigger pseudo-metric=1 to fire 'offline' alerts
      const fakeMetric = this.buildMetricData(device, MetricType.OFFLINE, 1, '', now, undefined)
      await this.alertEngine.evaluateDevice(device, [fakeMetric])

      if (emitDashboard) {
        const dashboardStats = await this.getDashboardStats()
        await this.emitWs('dashboard', 'dashboard.updated', {
          device_id: device.id,
          device_name: device.name,
          last_polled_at: device.lastPolledAt,
          status: device.status,
          global_stats: dashboardStats,
          updated_at: new Date().toISOString(),
        })
      }

      await this.emitWs(`device.${device.id}`, `device.${device.id}.updated`, {
        device_id: device.id,
        metrics: [],
        status: device.status,
      })

      return { success, device_id: device.id, metrics_count: 0 }
    }

    return { success, device_id: device.id, metrics_count: metricsData.length }
  }

  async collectAll(): Promise<void> {
    const now = DateTime.now()

    // Read global polling interval from settings (fallback for devices without a custom interval)
    const globalInterval = await this.settingsService.get<number>('polling_interval', 60)

    // Find devices that need polling — use per-device interval if set, otherwise use global setting
    const devices = await Device.query().where((query) => {
      query
        .whereNull('last_polled_at')
        .orWhereRaw(
          `last_polled_at < DATE_SUB(?, INTERVAL COALESCE(NULLIF(polling_interval, 0), ?) SECOND)`,
          [now.toSQL(), globalInterval]
        )
    })

    // Use p-map to limit concurrency (e.g. 10 devices at a time)
    // to prevent Event Loop blocking or overwhelming the network
    await pMap(
      devices,
      async (device) => {
        try {
          await this.collectForDevice(device, false)
        } catch (e: any) {
          logger.error(`collectForDevice failed via p-map: ${e.message}`)
        }
      },
      { concurrency: 10 }
    )

    if (devices.length > 0) {
      try {
        const dashboardStats = await this.getDashboardStats()
        await this.emitWs('dashboard', 'dashboard.updated', {
          global_stats: dashboardStats,
          updated_at: new Date().toISOString(),
        })
      } catch (e: any) {
        logger.error(`Failed to emit bulk dashboard update: ${e.message}`)
      }
    }

    // Run data retention cleanup
    await this.cleanupOldMetrics()
  }

  /**
   * Delete metrics older than `data_retention_days` (from settings, default 30 days).
   */
  private async cleanupOldMetrics(): Promise<void> {
    try {
      const retentionDays = await this.settingsService.get<number>('data_retention_days', 30)
      const cutoff = DateTime.now().minus({ days: retentionDays }).toFormat('yyyy-MM-dd HH:mm:ss')

      const result = await db.from('metrics').where('collected_at', '<', cutoff).delete()

      if (result[0] > 0) {
        logger.info(`Data retention: deleted ${result[0]} metrics older than ${retentionDays} days`)
      }
    } catch (e: any) {
      logger.error(`Data retention cleanup failed: ${e.message}`)
    }
  }

  async getDashboardStats(): Promise<Record<string, any>> {
    const totalCount = await Device.query().count('* as total')
    const onlineCount = await Device.query().where('status', 'online').count('* as total')
    const offlineCount = await Device.query().where('status', 'offline').count('* as total')
    const warningCount = await Device.query().where('status', 'warning').count('* as total')
    const criticalCount = await Device.query().where('status', 'critical').count('* as total')

    const activeIncidents = await Incident.query()
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .count('* as total')

    // @ts-ignore
    const db = await import('@adonisjs/lucid/services/db').then((m) => m.default)
    const averages = await db
      .from('metrics')
      .select('metric_type')
      .select(db.raw('AVG(value) as avg_value'))
      .whereIn('id', (query: any) => {
        query
          .from('metrics')
          .select(db.raw('MAX(id)'))
          .whereIn('metric_type', ['cpu', 'memory', 'disk'])
          .groupBy('device_id', 'metric_type')
      })
      .groupBy('metric_type')

    let avgCpu = 0
    let avgMemory = 0
    let avgDisk = 0

    for (const row of averages) {
      if (row.metric_type === 'cpu') avgCpu = Number(row.avg_value)
      if (row.metric_type === 'memory') avgMemory = Number(row.avg_value)
      if (row.metric_type === 'disk') avgDisk = Number(row.avg_value)
    }

    return {
      devices: {
        total: Number(totalCount[0].$extras.total),
        online: Number(onlineCount[0].$extras.total),
        offline: Number(offlineCount[0].$extras.total),
        warning: Number(warningCount[0].$extras.total),
        critical: Number(criticalCount[0].$extras.total),
      },
      active_incidents: Number(activeIncidents[0].$extras.total),
      cpu: avgCpu,
      memory: avgMemory,
      disk: avgDisk,
    }
  }

  private async emitWs(room: string, event: string, payload: any) {
    // Determine whether this service is running inside the background CLI or the main web server
    const app = await import('@adonisjs/core/services/app').then((m) => m.default)
    const isBackgroundJob = app.getEnvironment() !== 'web'

    // VERBOSE DEBUG LOGGING
    logger.info(
      `[emitWs] Environment: ${app.getEnvironment()} | isBackground: ${isBackgroundJob} | Room: ${room}`
    )

    if (isBackgroundJob) {
      try {
        await fetch('http://localhost:3333/api/internal/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room, event, payload }),
        })
        logger.info(`[emitWs] Successfully dispatched IPC payload to web server room: ${room}`)
      } catch (err: any) {
        logger.error(`IPC Broadcast Failed: ${err.message}`)
      }
    } else {
      logger.info(`[emitWs] Native WS emit to room: ${room}`)
      ws.io?.to(room).emit(event, payload)
    }
  }

  private buildMetricData(
    device: Device,
    type: MetricType,
    value: number,
    unit: string,
    collectedAt: DateTime,
    identifier?: string,
    metadata?: Record<string, any>
  ) {
    return {
      deviceId: device.id,
      metricType: type,
      value: value,
      unit: unit,
      identifier: identifier,
      metadata: metadata ? JSON.stringify(metadata) : null,
      collectedAt: collectedAt,
    }
  }
}

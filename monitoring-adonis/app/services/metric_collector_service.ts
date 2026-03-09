import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import IncidentLog from '#models/incident_log'
import { MetricType } from '../enums/metric_type.js'
import { AlertOperator } from '../enums/alert_enums.js'
import MetricCollectorFactory from '#services/metric_collector_factory'
import DiskCollector from '#services/collectors/disk_collector'
import NetworkCollector from '#services/collectors/network_collector'
import CustomCollector from '#services/collectors/custom_collector'
import AlertEngineService from '#services/alert_engine_service'
import SettingsService from '#services/settings_service'
import ProtocolResolver from '#services/protocol_resolver'
import DashboardService from '#services/dashboard_service'
import BroadcastService from '#services/broadcast_service'
import { DeviceStatus } from '../enums/device_status.js'
import { DeviceSpecs } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'
import pMap from 'p-map'
import db from '@adonisjs/lucid/services/db'

@inject()
export default class MetricCollectorService {
  /* ── Resilience constants ───────────────────────── */
  private static readonly DEVICE_TIMEOUT_MS = 30_000 // 30s max per device
  private static readonly CIRCUIT_FAILURE_THRESHOLD = 3 // open circuit after N consecutive failures
  private static readonly CIRCUIT_COOLDOWN_MS = 5 * 60_000 // 5-minute cooldown before retry

  /* ── Concurrency limits per protocol (bulkhead) ── */
  private static readonly CONCURRENCY_SNMP = 30
  private static readonly CONCURRENCY_WINRM = 10
  private static readonly CONCURRENCY_AGENT = 20
  private static readonly CONCURRENCY_OFFLINE = 5 // reduced for known-offline devices

  /* ── Circuit breaker state ──────────────────────── */
  private circuitBreakers = new Map<number, { failures: number; lastFailure: number }>()

  constructor(
    private factory: MetricCollectorFactory,
    protected diskCollector: DiskCollector,
    protected networkCollector: NetworkCollector,
    protected customCollector: CustomCollector,
    private alertEngine: AlertEngineService,
    private settingsService: SettingsService,
    private dashboardService: DashboardService,
    private broadcastService: BroadcastService,
    private protocol: ProtocolResolver
  ) {}

  /* ── Timeout helper ─────────────────────────────── */
  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Device collection timed out after ${ms}ms`)),
        ms
      )
      promise
        .then((v) => {
          clearTimeout(timer)
          resolve(v)
        })
        .catch((e) => {
          clearTimeout(timer)
          reject(e)
        })
    })
  }

  /* ── Circuit breaker helpers ────────────────────── */
  private isCircuitOpen(deviceId: number): boolean {
    const entry = this.circuitBreakers.get(deviceId)
    if (!entry) return false
    if (entry.failures >= MetricCollectorService.CIRCUIT_FAILURE_THRESHOLD) {
      if (Date.now() - entry.lastFailure < MetricCollectorService.CIRCUIT_COOLDOWN_MS) {
        return true // still cooling down
      }
      // cooldown expired → half-open, allow one retry
      entry.failures = 0
    }
    return false
  }

  private recordFailure(deviceId: number): void {
    const entry = this.circuitBreakers.get(deviceId) || { failures: 0, lastFailure: 0 }
    entry.failures++
    entry.lastFailure = Date.now()
    this.circuitBreakers.set(deviceId, entry)
  }

  private recordSuccess(deviceId: number): void {
    this.circuitBreakers.delete(deviceId)
  }

  /**
   * Collect all metrics for a single device, evaluate alerts,
   * update device status, and broadcast results via WebSocket.
   */
  async collectForDevice(
    device: Device,
    emitDashboard: boolean = true
  ): Promise<{ success: boolean; device_id: number; metrics_count: number }> {
    await device.load('spec')
    const metricsData: any[] = []
    const now = DateTime.now().toUTC()
    let success = true

    try {
      const collectors = this.factory.createForDevice(device)

      // ── Run all collectors in parallel (Promise.allSettled) ──
      const collectorTasks = collectors.map(async (collector) => {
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
          } else if (collector instanceof CustomCollector) {
            const customs = await this.customCollector.collectAll(device)
            for (const c of customs) {
              metricsData.push(
                this.buildMetricData(
                  device,
                  MetricType.CUSTOM,
                  c.value,
                  c.unit,
                  now,
                  c.identifier,
                  c.metadata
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
            } else {
              logger.debug(`Collector ${collector.getType()} returned null for device ${device.id}`)
            }
          }
        } catch (e: any) {
          logger.debug(
            `Collector ${collector.getType()} failed for device ${device.id}: ${e.message}`
          )
        }
      })

      await Promise.allSettled(collectorTasks)

      if (metricsData.length === 0) throw new Error('No metrics collected')

      device.status = DeviceStatus.ONLINE
      device.lastPolledAt = now
      await device.save()

      if (metricsData.length > 0) {
        metricsData.push(this.buildMetricData(device, MetricType.OFFLINE, 0, '', now, undefined))

        // Filter out any invalid values (null or NaN) before database insertion and broadcast
        const validMetrics = metricsData.filter((m) => {
          const val = Number(m.value)
          const isValid =
            m.value !== null &&
            m.value !== undefined &&
            typeof m.value !== 'object' &&
            !Number.isNaN(val) &&
            Number.isFinite(val)

          if (!isValid) {
            logger.warn(
              `Filtering out invalid metric for device ${device.id}: type=${m.metricType}, identifier=${m.identifier}, value=${m.value}`
            )
          } else {
            m.value = val
          }
          return isValid
        })

        if (validMetrics.length > 0) {
          const metricModule = await import('#models/metric')
          const MetricModel = metricModule.default
          if (!MetricModel) {
            throw new Error(
              `MetricModel is undefined! Module keys: ${Object.keys(metricModule).join(', ')}`
            )
          }
          const savedMetrics = await MetricModel.createMany(validMetrics)
          await this.alertEngine.evaluateDevice(device, savedMetrics)
        }

        // Use filtered metrics for broadcast
        metricsData.length = 0
        metricsData.push(...validMetrics)
      }

      // Emit dashboard update via WebSocket
      if (emitDashboard) {
        await this.emitDashboardUpdate(device)
      }

      // Format metrics to match what the frontend expects from getShowData/getLatestMetrics
      const groupedMetrics: Record<string, any[]> = {}
      const latest_metrics: Record<string, any> = {}

      for (const m of metricsData) {
        if (!groupedMetrics[m.metricType]) groupedMetrics[m.metricType] = []
        groupedMetrics[m.metricType].push({
          value: Number(m.value),
          collected_at: m.collectedAt.toMillis(),
          identifier: m.identifier,
        })

        const data = {
          value: m.value,
          unit: m.unit,
          collected_at: m.collectedAt.toMillis(),
          metadata: m.metadata,
        }

        if (m.metricType === 'disk' && m.identifier) {
          if (!latest_metrics.disk) latest_metrics.disk = {}
          latest_metrics.disk[m.identifier] = data
        } else if (m.metricType === 'custom' && m.identifier) {
          if (!latest_metrics.custom) latest_metrics.custom = {}
          latest_metrics.custom[m.identifier] = data
        } else {
          latest_metrics[m.metricType] = data
        }
      }

      // Emit device-specific update
      await this.broadcastService.emit(`device.${device.id}`, `device.${device.id}.updated`, {
        device_id: device.id,
        updated_at: now.toISO(),
        metrics: groupedMetrics,
        latest_metrics: latest_metrics,
        raw_metrics: metricsData, // fallback
        status: device.status,
        device_data: {
          sys_name: device.sysName,
          sys_location: device.sysLocation,
          sys_descr: device.sysDescr,
          ip_address: device.ipAddress,
          spec: device.spec ? device.spec.toJSON() : null,
        },
      })
    } catch (e: any) {
      success = false
      this.recordFailure(device.id)
      logger.error(`Metric collection failed for device ${device.id}: ${e.message}`)
      device.status = DeviceStatus.OFFLINE

      await device.save()

      // Trigger pseudo-metric=1 to fire 'offline' alerts
      const fakeMetric = this.buildMetricData(device, MetricType.OFFLINE, 1, '', now, undefined)
      await this.alertEngine.evaluateDevice(device, [fakeMetric])

      if (emitDashboard) {
        await this.emitDashboardUpdate(device)
      }

      // Persist the offline metric so history is recorded
      try {
        const metricModule = await import('#models/metric')
        const MetricModel = metricModule.default
        if (MetricModel) {
          await MetricModel.create(fakeMetric)
        }
      } catch (err: any) {
        logger.error(`Failed to save offline metric for device ${device.id}: ${err.message}`)
      }

      await this.broadcastService.emit(`device.${device.id}`, `device.${device.id}.updated`, {
        device_id: device.id,
        metrics: {},
        latestMetrics: {},
        raw_metrics: [],
        status: device.status,
      })

      return { success, device_id: device.id, metrics_count: 0 }
    }

    // After successful metrics collection, check if we need to sync system metadata
    // Periodic sync: every 1 hour or if metadata/specs are missing
    await device.load('spec')
    const hasMissingSpecs =
      !device.spec || !device.spec.cpuCores || !device.spec.ramTotalGb || !device.spec.osName

    const isTimeForSync =
      !device.lastSuccessfulPollAt || now.diff(device.lastSuccessfulPollAt, 'hours').hours >= 1

    const shouldSyncMetadata =
      !device.sysName || !device.sysDescr || hasMissingSpecs || isTimeForSync

    if (shouldSyncMetadata) {
      try {
        const protocolService = this.protocol.resolve(device)

        const info = await protocolService.getSystemInfo(device)
        let metadataChanged = false

        if (info && (info.sysName || info.sysDescr)) {
          if (info.sysName && device.sysName !== String(info.sysName)) {
            device.sysName = String(info.sysName)
            device.name = `${String(info.sysName)} (${device.connectionType})`
            metadataChanged = true
          }
          if (info.sysDescr && device.sysDescr !== String(info.sysDescr)) {
            device.sysDescr = String(info.sysDescr)
            metadataChanged = true
          }
          if (info.sysLocation && device.sysLocation !== String(info.sysLocation)) {
            device.sysLocation = String(info.sysLocation)
            metadataChanged = true
          }
          if (info.sysContact && device.sysContact !== String(info.sysContact)) {
            device.sysContact = String(info.sysContact)
            metadataChanged = true
          }

          logger.debug(`Synchronized metadata for device ${device.id}`)
        }

        // Always update this if the protocol service call didn't throw,
        // marking a successful communication attempt for metadata.
        device.lastSuccessfulPollAt = now
        metadataChanged = true

        if (metadataChanged) {
          await device.save()
        }

        // Sync Specs
        const specs = (await protocolService.getDeviceSpecs(device)) as DeviceSpecs | null
        logger.debug(`Synchronized specs for device ${device.id}: ${JSON.stringify(specs)}`)
        if (specs) {
          const deviceSpecModule = await import('#models/device_spec')
          const DeviceSpec = deviceSpecModule.default
          await DeviceSpec.updateOrCreate(
            { deviceId: device.id },
            {
              deviceId: device.id,
              cpuCores: specs.cpuCores ?? specs.cpucores,
              ramTotalGb: specs.ramTotalGb ?? specs.ramtotalgb,
              storageTotalGb: specs.storageTotalGb ?? specs.storagetotalgb,
              osName: specs.osName ?? specs.osname,
              osVersion: specs.osVersion ?? specs.osversion,
            }
          )
          // Refresh the spec relation on the device instance to avoid stale data in events
          await device.load('spec')
          logger.debug(`Synchronized hardware specs for device ${device.id}`)

          // CRITICAL: Emit update so the frontend sees the new specs in real-time
          if (emitDashboard) {
            await this.emitDashboardUpdate(device)
          }
        }
      } catch (err: any) {
        logger.debug(`Metadata/Specs sync failed for device ${device.id}: ${err.message}`)
      }
    }

    this.recordSuccess(device.id)
    return { success, device_id: device.id, metrics_count: metricsData.length }
  }

  /**
   * Collect metrics for all devices that are due for polling.
   *
   * Resilience features:
   * - Circuit breaker:  skip devices that failed N times in a row (5-min cooldown)
   * - Per-device timeout:  30s max per device prevents one host from blocking others
   * - Bulkhead isolation:  separate concurrency pools per protocol type
   * - Priority queueing:  healthy devices polled first with full concurrency
   */
  async collectAll(): Promise<void> {
    // Read global polling interval from settings (fallback for devices without a custom interval)
    const globalInterval = await this.settingsService.get<number>('polling_interval', 60)

    // Find devices that need polling — use per-device interval if set, otherwise use global setting
    const deviceModule = await import('#models/device')
    const DeviceModel = deviceModule.default
    if (!DeviceModel) {
      throw new Error(
        `DeviceModel is undefined for collectAll! Module keys: ${Object.keys(deviceModule).join(', ')}`
      )
    }
    const allDevices = await DeviceModel.query().where((query: any) => {
      query
        .whereNull('last_polled_at')
        .orWhereRaw(
          `last_polled_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL COALESCE(NULLIF(polling_interval, 0), ?) SECOND)`,
          [globalInterval]
        )
    })

    // ── Circuit breaker: filter out devices whose circuit is open ──
    const devices = (allDevices as Device[]).filter((d) => {
      if (this.isCircuitOpen(d.id)) {
        logger.debug(`Circuit open for device ${d.id} — skipping (cooldown active)`)
        return false
      }
      return true
    })

    if (devices.length === 0) return

    // ── Bulkhead isolation + priority queue ──
    // Split by protocol
    const snmp = { healthy: [] as Device[], offline: [] as Device[] }
    const winrm = { healthy: [] as Device[], offline: [] as Device[] }
    const agent = { healthy: [] as Device[], offline: [] as Device[] }

    for (const d of devices) {
      const bucket =
        d.connectionType === 'winrm' ? winrm : d.connectionType === 'local_agent' ? agent : snmp
      if (d.status === DeviceStatus.OFFLINE) {
        bucket.offline.push(d)
      } else {
        bucket.healthy.push(d)
      }
    }

    // Helper: collect with per-device timeout & failure tracking
    const safeCollect = async (device: Device) => {
      try {
        await this.withTimeout(
          this.collectForDevice(device, false),
          MetricCollectorService.DEVICE_TIMEOUT_MS
        )
        logger.info(`Successfully collected metrics for device ${device.id}`)
      } catch (e: any) {
        this.recordFailure(device.id)
        logger.error(`collectForDevice failed for device ${device.id}: ${e.message}`)
      }
    }

    // Phase 1: healthy devices — full concurrency per protocol (parallel bulkheads)
    await Promise.all([
      pMap(snmp.healthy, safeCollect, { concurrency: MetricCollectorService.CONCURRENCY_SNMP }),
      pMap(winrm.healthy, safeCollect, { concurrency: MetricCollectorService.CONCURRENCY_WINRM }),
      pMap(agent.healthy, safeCollect, { concurrency: MetricCollectorService.CONCURRENCY_AGENT }),
    ])

    // Phase 2: offline devices — reduced concurrency so they don't delay the healthy batch
    const allOffline = [...snmp.offline, ...winrm.offline, ...agent.offline]
    if (allOffline.length > 0) {
      await pMap(allOffline, safeCollect, {
        concurrency: MetricCollectorService.CONCURRENCY_OFFLINE,
      })
    }

    // Single dashboard broadcast at the end of the batch — avoids N expensive queries
    if (devices.length > 0) {
      try {
        const stats = await this.dashboardService.getStats()
        const snapshot = await this.dashboardService.getLiveSnapshot()
        await this.broadcastService.emit('dashboard', 'dashboard.updated', {
          global_stats: stats,
          devices: snapshot.devices,
          incidents: snapshot.incidents,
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

      // Simple cleanup for now. Recommendation: use node ace downsample:metrics via cron.
      await db.from('metrics').where('collected_at', '<', cutoff).delete()
    } catch (e: any) {
      logger.error(`Data retention cleanup failed: ${e.message}`)
    }
  }

  /**
   * Trigger immediate capture of top processes as "Heavy Logs"
   */
  async triggerHeavyLogging(device: Device) {
    logger.warn(`[HeavyLogging] Triggered for device ${device.id} due to persistent anomalies.`)
    try {
      const processes = await this.protocol.resolve(device).getProcesses(device)
      if (processes && processes.length > 0) {
        const topProcesses = processes.slice(0, 10).map((p: any) => ({
          name: p.name,
          cpu: p.cpu,
          mem: p.mem,
        }))

        // Persist as Incident Log
        await IncidentLog.create({
          deviceId: device.id,
          type: 'heavy_log',
          data: {
            top_processes: topProcesses,
            total_processes: processes.length,
          },
        })

        // ALSO: Create a formal Incident so it appears in the "Heavy Logs" list
        const { default: Alert } = await import('#models/alert')
        const { default: Incident } = await import('#models/incident')
        const { IncidentStatus } = await import('../enums/incident_status.js')

        const aiAlert = await Alert.firstOrCreate(
          { name: 'AI Anomaly Detection' },
          {
            name: 'AI Anomaly Detection',
            metricType: 'ai_anomaly',
            operator: AlertOperator.GT,
            threshold: 0.85,
            severity: 'critical' as any,
            isActive: true,
          }
        )

        await Incident.create({
          alertId: aiAlert.id,
          deviceId: device.id,
          status: IncidentStatus.OPEN,
          severity: 'critical',
          message: `AI Anomaly Detected: Forensic data captured`,
          triggeredValue: 1, // Dummy value
          triggeredAt: DateTime.now(),
        })

        // Also save as a metric for historical trending
        const metricModule = await import('#models/metric')
        const MetricModel = metricModule.default
        await MetricModel.create({
          deviceId: device.id,
          metricType: MetricType.PROCESS_STATS,
          value: processes.length,
          unit: 'count',
          metadata: {
            top_processes: topProcesses,
            is_heavy_log: true,
            triggered_at: DateTime.now().toISO(),
          },
          collectedAt: DateTime.now(),
        })

        // Broadcast the heavy log event
        await this.broadcastService.emit('ai_insights', 'ai_insights.heavy_log', {
          device_id: device.id,
          device_name: device.name,
          processes: topProcesses,
        })
      }
    } catch (err: any) {
      logger.error(`[HeavyLogging] Failed for device ${device.id}: ${err.message}`)
    }
  }

  /**
   * Emit a consolidated dashboard update via WebSocket.
   */
  private async emitDashboardUpdate(device: Device): Promise<void> {
    try {
      const stats = await this.dashboardService.getStats()
      const snapshot = await this.dashboardService.getLiveSnapshot()
      await this.broadcastService.emit('dashboard', 'dashboard.updated', {
        device_id: device.id,
        device_name: device.name,
        last_polled_at: device.lastPolledAt,
        status: device.status,
        global_stats: stats,
        devices: snapshot.devices,
        incidents: snapshot.incidents,
        updated_at: new Date().toISOString(),
      })
    } catch (e: any) {
      logger.error(`Failed to emit dashboard update: ${e.message}`)
    }
  }

  /**
   * Build a metric data object ready for bulk insertion.
   */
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
      metadata: metadata || null,
      collectedAt: collectedAt,
    }
  }
}

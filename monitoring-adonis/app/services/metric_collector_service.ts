import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../enums/metric_type.js'
import MetricCollectorFactory from '#services/metric_collector_factory'
import DiskCollector from '#services/collectors/disk_collector'
import NetworkCollector from '#services/collectors/network_collector'
import CustomCollector from '#services/collectors/custom_collector'
import DatabaseCollector from '#services/collectors/database_collector'
import AlertEngineService from '#services/alert_engine_service'
import SettingsService, {
  normalizePollingInterval,
  normalizeRetentionDays,
} from '#services/settings_service'
import ProtocolResolver from '#services/protocol_resolver'
import DashboardService from '#services/dashboard_service'
import BroadcastService from '#services/broadcast_service'
import { DeviceStatus } from '../enums/device_status.js'
import { DeviceSpecs } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'
import pMap from 'p-map'
import db from '@adonisjs/lucid/services/db'
import DeviceSpec from '#models/device_spec'
import DockerService from '#services/docker_service'
import MetricCacheService from '#services/metric_cache_service'

@inject()
export default class MetricCollectorService {
  /* ── Resilience constants ───────────────────────── */
  private static readonly DEVICE_TIMEOUT_MS = 120_000 // 120s max per device (increased for sequential WinRM)
  private static readonly CIRCUIT_FAILURE_THRESHOLD = 3 // open circuit after N consecutive failures
  private static readonly CIRCUIT_COOLDOWN_MS = 5 * 60_000 // 5-minute cooldown before retry

  /* ── Concurrency limits per protocol (bulkhead) ── */
  private static readonly CONCURRENCY_SNMP = 30
  private static readonly CONCURRENCY_WINRM = 10
  private static readonly CONCURRENCY_AGENT = 20
  private static readonly CONCURRENCY_OFFLINE = 5 // reduced for known-offline devices

  /* ── Circuit breaker state ──────────────────────── */
  private circuitBreakers = new Map<number, { failures: number; lastFailure: number }>()
  private activePolls = new Set<number>()
  private lastCleanupAt = 0

  constructor(
    private factory: MetricCollectorFactory,
    protected diskCollector: DiskCollector,
    protected networkCollector: NetworkCollector,
    protected customCollector: CustomCollector,
    private alertEngine: AlertEngineService,
    private settingsService: SettingsService,
    private dashboardService: DashboardService,
    private broadcastService: BroadcastService,
    private protocol: ProtocolResolver,
    private dockerService: DockerService,
    private metricCacheService: MetricCacheService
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
    emitDashboard: boolean = true,
    force: boolean = false
  ): Promise<{ success: boolean; device_id: number; metrics_count: number }> {
    if (this.activePolls.has(device.id)) {
      logger.debug(`Poll already in progress for device ${device.id} — skipping`)
      return { success: false, device_id: device.id, metrics_count: 0 }
    }

    if (device.status === DeviceStatus.DISABLED && !force) {
      logger.debug(`Device ${device.id} is disabled — skipping collection`)
      return { success: true, device_id: device.id, metrics_count: 0 }
    }

    this.activePolls.add(device.id)

    try {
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
              const disks = await this.diskCollector.collectAll(device, force)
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
              const ifaces = await this.networkCollector.collectAll(device, force)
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
              const customs = await this.customCollector.collectAll(device, force)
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
            } else if (collector instanceof DatabaseCollector) {
              const results = await collector.collectAll(device, force)
              for (const r of results) {
                metricsData.push(
                  this.buildMetricData(
                    device,
                    MetricType.DATABASE,
                    r.value,
                    r.unit,
                    now,
                    r.identifier,
                    r.metadata
                  )
                )
              }
            } else {
              const result = await collector.collect(device, force)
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
            logger.debug(
              `Collector ${collector.getType()} failed for device ${device.id}: ${e.message}`
            )
          }
        })

        await Promise.allSettled(collectorTasks)

        // ── Docker Metrics Broadcast (Live) ──
        if (device.has_docker) {
          try {
            await this.dockerService.broadcastMetrics(device)
          } catch (e: any) {
            logger.debug(`Docker metrics broadcast failed for device ${device.id}: ${e.message}`)
          }
        }

        if (metricsData.length === 0) throw new Error('No metrics collected')

        device.status = DeviceStatus.ONLINE
        device.last_polled_at = now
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
                `Filtering out invalid metric for device ${device.id}: type=${m.metric_type}, identifier=${m.identifier}, value=${m.value}`
              )
            } else {
              m.value = val
            }
            return isValid
          })

          if (validMetrics.length > 0) {
            // Buffer collected metrics in memory cache instead of direct DB insert on each poll
            this.metricCacheService.buffer(validMetrics)
            await this.alertEngine.evaluateDevice(device, validMetrics)
          }

          // Use filtered metrics for broadcast
          metricsData.length = 0
          metricsData.push(...validMetrics)
        }

        // ── Consolidate dashboard updates ──
        // This will be called once at the end of the full process to avoid double-broadcasts.

        // After successful metrics collection, check if we need to sync system metadata
        // Periodic sync: every 1 hour or if metadata/specs are missing
        await device.load('spec')
        const hasMissingSpecs =
          !device.spec ||
          !device.spec.cpu_cores ||
          !device.spec.ram_total_gb ||
          !device.spec.os_name

        const isTimeForSync =
          !device.last_successful_poll_at ||
          now.diff(device.last_successful_poll_at, 'hours').hours >= 1

        const shouldSyncMetadata =
          force ||
          !device.sys_name ||
          !device.sys_descr ||
          hasMissingSpecs ||
          isTimeForSync ||
          device.connection_type === 'local_agent'

        if (shouldSyncMetadata) {
          try {
            const protocolService = this.protocol.resolve(device)

            // ── Parallelize metadata and spec gathering ──
            // This is a major latency bottleneck, gathering these in parallel reduces time to the slowest single call.
            const [info, specs] = await Promise.all([
              protocolService.getSystemInfo(device, force).catch((err) => {
                logger.debug(`System Info sync failed for device ${device.id}: ${err.message}`)
                return null
              }),
              protocolService.getDeviceSpecs(device, force).catch((err) => {
                logger.debug(`Specs sync failed for device ${device.id}: ${err.message}`)
                return null
              }),
            ])

            let metadataChanged = false

            // Process System Info
            if (info && (info.sys_name || info.sys_descr)) {
              if (info.sys_name && device.sys_name !== String(info.sys_name)) {
                device.sys_name = String(info.sys_name)
                device.name = `${String(info.sys_name)} (${device.connection_type})`
                metadataChanged = true
              }
              if (info.sys_descr && device.sys_descr !== String(info.sys_descr)) {
                device.sys_descr = String(info.sys_descr)
                metadataChanged = true
              }
              if (info.sys_location && device.sys_location !== String(info.sys_location)) {
                device.sys_location = String(info.sys_location)
                metadataChanged = true
              }
              if (info.sys_contact && device.sys_contact !== String(info.sys_contact)) {
                device.sys_contact = String(info.sys_contact)
                metadataChanged = true
              }

              logger.debug(`Synchronized metadata for device ${device.id}`)
            }

            // Always update this if the protocol service call didn't throw,
            // marking a successful communication attempt for metadata.
            device.last_successful_poll_at = now
            metadataChanged = true

            if (metadataChanged) {
              await device.save()
            }

            // Process Specs
            if (specs) {
              const specData = specs as DeviceSpecs
              const updatedSpec = await DeviceSpec.updateOrCreate(
                { device_id: device.id },
                {
                  device_id: device.id,
                  cpu_cores: specData.cpu_cores ?? specData.cpucores,
                  ram_total_gb: specData.ram_total_gb ?? specData.ramtotalgb,
                  storage_total_gb: specData.storage_total_gb ?? specData.storagetotalgb,
                  os_name: specData.os_name ?? specData.osname,
                  os_version: specData.os_version ?? specData.osversion,
                }
              )
              // Refresh relation so broadcast has it
              device.$setRelated('spec', updatedSpec)
              logger.debug(`Synchronized hardware specs for device ${device.id}`)
            }
          } catch (err: any) {
            logger.debug(`Metadata/Specs sync failed for device ${device.id}: ${err.message}`)
          }
        }

        // Dynamic Realtime Specs parsing from live metrics
        if (device.spec && !shouldSyncMetadata) {
          let dynamicRamTotalGb: number | null = null
          let diskTotalKb = 0
          let hasDiskMetrics = false

          for (const m of metricsData) {
            if (m.metric_type === 'memory' && m.metadata?.total_kb) {
              dynamicRamTotalGb = Math.round((m.metadata.total_kb / 1024 / 1024) * 100) / 100
            }
            if (m.metric_type === 'disk' && m.metadata?.total_kb) {
              diskTotalKb += m.metadata.total_kb
              hasDiskMetrics = true
            }
          }

          let dynamicStorageTotalGb = hasDiskMetrics
            ? Math.round((diskTotalKb / 1024 / 1024) * 100) / 100
            : null

          let specsChanged = false
          if (dynamicRamTotalGb !== null && device.spec.ram_total_gb !== dynamicRamTotalGb) {
            device.spec.ram_total_gb = dynamicRamTotalGb
            specsChanged = true
          }
          if (
            dynamicStorageTotalGb !== null &&
            device.spec.storage_total_gb !== dynamicStorageTotalGb
          ) {
            device.spec.storage_total_gb = dynamicStorageTotalGb
            specsChanged = true
          }

          if (specsChanged) {
            await device.spec.save()
          }
        }

        // Format metrics to match what the frontend expects from getShowData/getLatestMetrics
        const groupedMetrics: Record<string, any[]> = {}
        const latest_metrics: Record<string, any> = {}

        for (const m of metricsData) {
          if (!groupedMetrics[m.metric_type]) groupedMetrics[m.metric_type] = []
          groupedMetrics[m.metric_type].push({
            value: Number(m.value),
            collected_at: m.collected_at.toMillis(),
            identifier: m.identifier,
          })

          const data = {
            value: m.value,
            unit: m.unit,
            collected_at: m.collected_at.toMillis(),
            metadata: m.metadata,
          }

          if (m.metric_type === 'disk' && m.identifier) {
            if (!latest_metrics.disk) latest_metrics.disk = {}
            latest_metrics.disk[m.identifier] = data
          } else if (m.metric_type === 'custom' && m.identifier) {
            if (!latest_metrics.custom) latest_metrics.custom = {}
            latest_metrics.custom[m.identifier] = data
          } else if (m.metric_type === 'database' && m.identifier) {
            if (!latest_metrics.database) latest_metrics.database = {}
            latest_metrics.database[m.identifier] = data
          } else {
            latest_metrics[m.metric_type] = data
          }
        }

        // Fetch current incident counts for the device
        const [openIncRes, ackIncRes] = await Promise.all([
          db
            .from('incidents')
            .where('device_id', device.id)
            .andWhereNull('parent_id')
            .andWhere('status', 'open')
            .count('* as total'),
          db
            .from('incidents')
            .where('device_id', device.id)
            .andWhereNull('parent_id')
            .andWhere('status', 'acknowledged')
            .count('* as total'),
        ])
        const openIncidentsCount = Number(openIncRes[0]?.$extras?.total || 0)
        const acknowledgedIncidentsCount = Number(ackIncRes[0]?.$extras?.total || 0)

        // Emit device-specific update
        await this.broadcastService.emit(`room:device:${device.id}`, `device.updated`, {
          device_id: device.id,
          updated_at: now.toISO(),
          metrics: groupedMetrics,
          latest_metrics: latest_metrics,
          latestMetrics: latest_metrics,
          raw_metrics: metricsData, // fallback
          status: device.status,
          open_incidents_count: openIncidentsCount,
          acknowledged_incidents_count: acknowledgedIncidentsCount,
          device_data: {
            sys_name: device.sys_name,
            sys_location: device.sys_location,
            sys_descr: device.sys_descr,
            ip_address: device.ip_address,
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

        // Buffer the offline metric so it is recorded in history on next flush
        this.metricCacheService.buffer(fakeMetric)

        await this.broadcastService.emit(`room:device:${device.id}`, `device.updated`, {
          device_id: device.id,
          metrics: {},
          latest_metrics: {},
          raw_metrics: [],
          status: device.status,
        })

        return { success, device_id: device.id, metrics_count: 0 }
      }

      this.recordSuccess(device.id)

      // Final dashboard broadcast — done ONCE at the end of all processing
      if (emitDashboard) {
        await this.emitDashboardUpdate(device)
      }
      return { success, device_id: device.id, metrics_count: metricsData.length }
    } finally {
      this.activePolls.delete(device.id)
    }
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
    // Retention runs here (throttled to hourly) so it still runs when no device is due for polling.
    await this.cleanupOldMetrics()

    // Effective interval priority: device.polling_interval > owner's setting > global setting.
    // Previously only the global row was read, so intervals saved by users were ignored.
    const { global, byUser } = await this.settingsService.getPerUser<number>('polling_interval', 60)
    const globalInterval = normalizePollingInterval(global, 60)

    const candidates = await Device.query().whereNot('status', DeviceStatus.DISABLED)
    const nowMs = Date.now()
    const allDevices = candidates.filter((d) => {
      if (!d.last_polled_at) return true
      const interval =
        d.polling_interval && d.polling_interval > 0
          ? normalizePollingInterval(d.polling_interval, globalInterval)
          : normalizePollingInterval(
              d.user_id !== null && byUser.has(d.user_id) ? byUser.get(d.user_id) : globalInterval,
              globalInterval
            )
      // 2s tolerance: the scheduler ticks every 10s, so a 60s interval shouldn't slip to 70s.
      return nowMs - d.last_polled_at.toMillis() >= interval * 1000 - 2000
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
        d.connection_type === 'winrm' ? winrm : d.connection_type === 'local_agent' ? agent : snmp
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
        logger.debug(`Successfully collected metrics for device ${device.id}`)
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
      // Group devices by userId to avoid broadcasting everyone's data to everyone
      const userIds = [...new Set(devices.map((d) => d.user_id).filter(Boolean))] as number[]

      for (const uid of userIds) {
        try {
          const stats = await this.dashboardService.getStats(uid)
          const snapshot = await this.dashboardService.getLiveSnapshot(uid)

          // Deep clean the payload to ensure no circular references or internal Lucid/Luxon objects
          // are passed to the IPC relay, which can cause cryptic 'writeSym' errors in fetch/undici.
          const cleanPayload = JSON.parse(
            JSON.stringify({
              global_stats: stats,
              devices: snapshot.devices,
              incidents: snapshot.incidents,
              updated_at: new Date().toISOString(),
            })
          )

          await this.broadcastService.emit(`room:user:${uid}`, 'dashboard.updated', cleanPayload)
        } catch (e: any) {
          logger.error(
            e,
            `Failed to emit bulk dashboard update for user ${uid}: ${e.message}${e.stack ? `\n${e.stack}` : ''}`
          )
        }
      }
    }
  }

  /**
   * Delete metrics older than `data_retention_days` (from settings, default 30 days).
   * Throttled to run at most once per hour instead of every poll cycle.
   */
  private async cleanupOldMetrics(): Promise<void> {
    const ONE_HOUR_MS = 60 * 60 * 1000
    if (Date.now() - this.lastCleanupAt < ONE_HOUR_MS) {
      return
    }

    try {
      this.lastCleanupAt = Date.now()

      // Retention is a per-user setting (users save it under their own userId), falling back
      // to the global value. Group devices by their effective retention so each distinct value
      // is one batched DELETE using the (device_id, collected_at) index.
      const { global, byUser } = await this.settingsService.getPerUser<number>(
        'data_retention_days',
        30
      )
      const devices = await db.from('devices').select('id', 'user_id')
      const devicesByDays = new Map<number, number[]>()
      for (const d of devices) {
        const days = normalizeRetentionDays(
          d.user_id !== null && byUser.has(d.user_id) ? byUser.get(d.user_id) : global
        )
        if (days === null) continue // 0 = keep forever
        if (!devicesByDays.has(days)) devicesByDays.set(days, [])
        devicesByDays.get(days)!.push(d.id)
      }

      // Delete in small batches to avoid long locks, huge undo logs and replication lag.
      const BATCH = 5000
      let totalDeleted = 0
      for (const [days, ids] of devicesByDays) {
        const cutoff = DateTime.now().minus({ days }).toFormat('yyyy-MM-dd HH:mm:ss')
        for (let i = 0; i < ids.length; i += 500) {
          const chunk = ids.slice(i, i + 500)
          const placeholders = chunk.map(() => '?').join(',')
          while (true) {
            const [res] = await db.rawQuery(
              `DELETE FROM metrics WHERE device_id IN (${placeholders}) AND collected_at < ? LIMIT ?`,
              [...chunk, cutoff, BATCH]
            )
            const affected = res?.affectedRows ?? 0
            totalDeleted += affected
            if (affected < BATCH) break
          }
          // Rollups follow the same retention. bucket_seconds IN (...) lets the
          // (device_id, bucket_seconds, bucket_start, ...) primary key range-scan bucket_start.
          while (true) {
            const [res] = await db.rawQuery(
              `DELETE FROM metrics_rollups WHERE device_id IN (${placeholders})
                 AND bucket_seconds IN (300, 3600) AND bucket_start < ? LIMIT ?`,
              [...chunk, cutoff, BATCH]
            )
            if ((res?.affectedRows ?? 0) < BATCH) break
          }
        }
      }
      if (totalDeleted > 0) {
        logger.info(`[Retention] Deleted ${totalDeleted} metrics past retention`)
      }

      // Cleanup any inactive connections
      await db.from('device_active_users').where('is_active', false).delete()
    } catch (e: any) {
      logger.error(`Data retention cleanup failed: ${e.message}`)
    }
  }

  /**
   * Emit a consolidated dashboard update via WebSocket.
   */
  private async emitDashboardUpdate(device: Device): Promise<void> {
    if (!device.user_id) return
    try {
      const stats = await this.dashboardService.getStats(device.user_id)
      const snapshot = await this.dashboardService.getLiveSnapshot(device.user_id)

      const cleanPayload = JSON.parse(
        JSON.stringify({
          device_id: device.id,
          device_name: device.name,
          last_polled_at: device.last_polled_at,
          status: device.status,
          global_stats: stats,
          devices: snapshot.devices,
          incidents: snapshot.incidents,
          updated_at: new Date().toISOString(),
        })
      )

      await this.broadcastService.emit(
        `room:user:${device.user_id}`,
        'dashboard.updated',
        cleanPayload
      )
    } catch (e: any) {
      logger.error(
        e,
        `Failed to emit dashboard update for device ${device.id}: ${e.message}${e.stack ? `\n${e.stack}` : ''}`
      )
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
      device_id: device.id,
      metric_type: type,
      value: value,
      unit: unit,
      identifier: identifier,
      metadata: metadata || null,
      collected_at: collectedAt,
    }
  }
}

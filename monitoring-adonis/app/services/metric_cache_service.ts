import { upsertLatestMetrics } from '#services/metric_latest_service'
import { upsertRollups } from '#services/metric_rollup_service'
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import Metric from '#models/metric'
import db from '@adonisjs/lucid/services/db'
import { MetricType } from '../enums/metric_type.js'

export interface CachedMetricItem {
  device_id: number
  metric_type: MetricType | string
  value: number
  unit: string
  identifier?: string | null
  metadata?: Record<string, any> | null
  collected_at: DateTime
}

@inject()
export default class MetricCacheService {
  /**
   * Safety ceiling: max number of metric items to keep in the flush buffer
   * to prevent memory leaks if the database is offline for a prolonged period.
   */
  public static readonly MAX_BUFFER_SIZE = 200_000

  /**
   * Number of rows to insert in a single batch within the transaction.
   */
  public static readonly FLUSH_CHUNK_SIZE = 500

  /**
   * Max items per device in the recent metrics cache.
   */
  public static readonly MAX_RECENT_PER_DEVICE = 1_000

  /**
   * In-memory queue of collected raw metrics waiting to be batch inserted into MySQL.
   */
  private static flushBuffer: CachedMetricItem[] = []

  /**
   * Latest metric values per device for instantaneous O(1) reads.
   * Map: deviceId -> { cpu: {...}, memory: {...}, disk: { '/dev/sda': {...} }, ... }
   */
  private static latestMetricsMap: Map<number, Record<string, any>> = new Map()

  /**
   * Recent in-memory metrics window per device to seamlessly bridge the gap
   * between the live polls and the 5-minute database flush.
   * Map: deviceId -> CachedMetricItem[]
   */
  private static recentMetricsMap: Map<number, CachedMetricItem[]> = new Map()

  /**
   * Flag indicating whether a database flush is currently executing.
   */
  private static isFlushing: boolean = false

  /**
   * Timestamp of the last successful database flush.
   */
  private static lastFlushedAt: DateTime | null = null

  /**
   * Buffer new metric(s) in memory.
   * Updates:
   * 1. The flush queue for 5-minute MySQL batch writes
   * 2. The latest metrics store for instant lookups
   * 3. The recent metrics ring buffer for live chart rendering
   */
  public buffer(items: CachedMetricItem | CachedMetricItem[]): void {
    const list = Array.isArray(items) ? items : [items]
    if (list.length === 0) return

    for (const item of list) {
      // 1. Guard against buffer overflow
      if (MetricCacheService.flushBuffer.length >= MetricCacheService.MAX_BUFFER_SIZE) {
        logger.warn(
          `[MetricCacheService] Buffer reached maximum limit (${MetricCacheService.MAX_BUFFER_SIZE}). Dropping oldest entries.`
        )
        MetricCacheService.flushBuffer.splice(0, 5_000)
      }

      MetricCacheService.flushBuffer.push(item)

      // 2. Update latest metrics for this device
      this.updateLatestMetric(item)

      // 3. Update recent metrics for this device
      this.updateRecentMetric(item)
    }
  }

  /**
   * Update the in-memory latest metrics snapshot for a device.
   */
  private updateLatestMetric(item: CachedMetricItem): void {
    const ts =
      item.collected_at instanceof DateTime
        ? item.collected_at.toMillis()
        : new Date(item.collected_at).getTime()

    const data = {
      value: item.value,
      unit: item.unit,
      collected_at: ts,
      metadata: item.metadata || null,
    }

    let deviceMap = MetricCacheService.latestMetricsMap.get(item.device_id)
    if (!deviceMap) {
      deviceMap = {}
      MetricCacheService.latestMetricsMap.set(item.device_id, deviceMap)
    }

    const type = item.metric_type as string
    if (
      (type === 'disk' ||
        type === 'custom' ||
        type === 'database' ||
        type.startsWith('network')) &&
      item.identifier
    ) {
      if (!deviceMap[type]) deviceMap[type] = {}
      deviceMap[type][item.identifier] = data
    } else {
      deviceMap[type] = data
    }
  }

  /**
   * Append to the recent metrics window for the device.
   */
  private updateRecentMetric(item: CachedMetricItem): void {
    let recent = MetricCacheService.recentMetricsMap.get(item.device_id)
    if (!recent) {
      recent = []
      MetricCacheService.recentMetricsMap.set(item.device_id, recent)
    }

    recent.push(item)
    if (recent.length > MetricCacheService.MAX_RECENT_PER_DEVICE) {
      recent.splice(0, recent.length - MetricCacheService.MAX_RECENT_PER_DEVICE)
    }
  }

  /**
   * Retrieve cached latest metrics for a specific device.
   */
  public getLatest(deviceId: number): Record<string, any> | null {
    return MetricCacheService.latestMetricsMap.get(deviceId) || null
  }

  /**
   * Retrieve cached latest metrics for a list of device IDs.
   */
  public getLatestForDevices(deviceIds: number[]): Record<number, Record<string, any>> {
    const result: Record<number, Record<string, any>> = {}
    for (const id of deviceIds) {
      const cached = MetricCacheService.latestMetricsMap.get(id)
      if (cached && Object.keys(cached).length > 0) {
        result[id] = cached
      }
    }
    return result
  }

  /**
   * Populate latest metrics from an external source (e.g. database query on cold start).
   */
  public primeLatest(deviceId: number, metrics: Record<string, any>): void {
    if (!MetricCacheService.latestMetricsMap.has(deviceId)) {
      MetricCacheService.latestMetricsMap.set(deviceId, metrics)
    }
  }

  /**
   * Get unpersisted/recent metrics for a specific device.
   * Useful when populating show data before the 5-minute database flush occurs.
   */
  public getRecent(deviceId: number, since?: DateTime): CachedMetricItem[] {
    const list = MetricCacheService.recentMetricsMap.get(deviceId)
    if (!list || list.length === 0) return []

    if (!since) {
      return [...list]
    }

    const sinceMs = since.toMillis()
    return list.filter((m) => {
      const ts =
        m.collected_at instanceof DateTime
          ? m.collected_at.toMillis()
          : new Date(m.collected_at).getTime()
      return ts >= sinceMs
    })
  }

  /**
   * Flush all buffered metrics from memory into the MySQL database in chunks.
   * Executed every 5 minutes by the scheduler or on graceful shutdown.
   */
  public async flush(): Promise<{ flushedCount: number; success: boolean }> {
    if (MetricCacheService.isFlushing) {
      logger.debug('[MetricCacheService] Flush already in progress, skipping overlapping run')
      return { flushedCount: 0, success: false }
    }

    if (MetricCacheService.flushBuffer.length === 0) {
      logger.debug('[MetricCacheService] No metrics to flush')
      return { flushedCount: 0, success: true }
    }

    MetricCacheService.isFlushing = true
    // Atomically drain current buffer
    const toFlush = MetricCacheService.flushBuffer.splice(0, MetricCacheService.flushBuffer.length)

    logger.info(`[MetricCacheService] Starting 5-minute flush of ${toFlush.length} metrics to database...`)

    try {
      await db.transaction(async (trx) => {
        for (let i = 0; i < toFlush.length; i += MetricCacheService.FLUSH_CHUNK_SIZE) {
          const chunk = toFlush.slice(i, i + MetricCacheService.FLUSH_CHUNK_SIZE)
          await Metric.createMany(
            chunk.map((m) => ({
              device_id: m.device_id,
              metric_type: m.metric_type as MetricType,
              value: m.value,
              unit: m.unit,
              identifier: m.identifier || null,
              metadata: m.metadata || null,
              collected_at:
                m.collected_at instanceof DateTime
                  ? m.collected_at
                  : DateTime.fromISO(m.collected_at as any),
            })),
            { client: trx }
          )
        }
        await upsertLatestMetrics(toFlush as any, trx)
        await upsertRollups(toFlush as any, trx)
      })

      MetricCacheService.lastFlushedAt = DateTime.now()
      logger.info(
        `[MetricCacheService] Successfully flushed ${toFlush.length} metrics to database (at ${MetricCacheService.lastFlushedAt.toISO()})`
      )

      this.cleanupStaleRecent()
      return { flushedCount: toFlush.length, success: true }
    } catch (err: any) {
      logger.error(`[MetricCacheService] Database flush failed: ${err.message}`)
      // Prepend the items back to the flush buffer so they can be retried next cycle
      MetricCacheService.flushBuffer.unshift(...toFlush)

      // Guard against runaway size
      if (MetricCacheService.flushBuffer.length > MetricCacheService.MAX_BUFFER_SIZE) {
        MetricCacheService.flushBuffer.splice(MetricCacheService.MAX_BUFFER_SIZE)
      }
      return { flushedCount: 0, success: false }
    } finally {
      MetricCacheService.isFlushing = false
    }
  }

  /**
   * Purge entries in recentMetricsMap older than 1 hour to keep memory bounded.
   */
  private cleanupStaleRecent(): void {
    const oneHourAgo = DateTime.now().minus({ hours: 1 }).toMillis()
    for (const [deviceId, items] of MetricCacheService.recentMetricsMap.entries()) {
      const fresh = items.filter((m) => {
        const ts =
          m.collected_at instanceof DateTime
            ? m.collected_at.toMillis()
            : new Date(m.collected_at).getTime()
        return ts >= oneHourAgo
      })
      if (fresh.length === 0) {
        MetricCacheService.recentMetricsMap.delete(deviceId)
      } else {
        MetricCacheService.recentMetricsMap.set(deviceId, fresh)
      }
    }
  }

  /**
   * Health and monitoring status of the cache.
   */
  public getStats() {
    return {
      bufferedCount: MetricCacheService.flushBuffer.length,
      trackedDevices: MetricCacheService.latestMetricsMap.size,
      recentMetricsDevices: MetricCacheService.recentMetricsMap.size,
      lastFlushedAt: MetricCacheService.lastFlushedAt?.toISO() || null,
      isFlushing: MetricCacheService.isFlushing,
    }
  }
}

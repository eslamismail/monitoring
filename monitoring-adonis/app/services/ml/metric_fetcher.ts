/**
 * Optimized Metric Fetching Module
 * - Caches metric queries
 * - Batch queries for multiple metric types
 * - Implements LRU caching for recent queries
 */

import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'

import { MetricHistory, RawMetricRow, MetricTypeValue } from './ml_types.js'
import { normalizeMetricValue } from './ml_helpers.js'
import { MetricType } from '../../enums/metric_type.js'

export interface QueryCacheEntry {
  data: MetricHistory[]
  timestamp: number
  ttl: number
}

export class MetricFetcher {
  private queryCache: Map<string, QueryCacheEntry> = new Map()
  private readonly MAX_CACHE_ENTRIES = 50
  private readonly DEFAULT_CACHE_TTL = 60000 // 1 minute

  /**
   * Generates a cache key for metric queries
   */
  private getCacheKey(deviceId: number, historyDays: number): string {
    const daysBucket = Math.floor(historyDays / 7) * 7 // Bucket by weeks
    return `metrics:${deviceId}:${daysBucket}d`
  }

  /**
   * Clears expired cache entries
   */
  private pruneCache(): void {
    const now = Date.now()
    let pruned = 0

    for (const [key, entry] of this.queryCache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.queryCache.delete(key)
        pruned++
      }
    }

    // If cache is too large, remove oldest entries by insertion freshness (timestamp)
    if (this.queryCache.size > this.MAX_CACHE_ENTRIES) {
      const over = this.queryCache.size - this.MAX_CACHE_ENTRIES
      const ranked = [...this.queryCache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp)
      for (let i = 0; i < over; i++) {
        this.queryCache.delete(ranked[i][0])
      }
    }

    if (pruned > 0) {
      logger.debug(`[MetricFetcher] Pruned ${pruned} expired cache entries`)
    }
  }

  /**
   * Check if cached data is still valid
   */
  private isCacheValid(entry: QueryCacheEntry): boolean {
    return Date.now() - entry.timestamp < entry.ttl
  }

  /**
   * Fetch metrics with intelligent caching
   * - Returns cached results if valid
   * - Falls back to database on cache miss
   * - Normalizes metric values efficiently
   */
  async getMetrics(
    deviceId: number,
    historyDays: number,
    metricTypes: MetricTypeValue[] = [
      MetricType.CPU,
      MetricType.MEMORY,
      MetricType.DISK,
      MetricType.PROCESS_STATS,
      MetricType.NETWORK_IN,
      MetricType.NETWORK_OUT,
    ]
  ): Promise<MetricHistory[]> {
    const cacheKey = this.getCacheKey(deviceId, historyDays)

    // Check cache first
    const cached = this.queryCache.get(cacheKey)
    if (cached && this.isCacheValid(cached)) {
      return cached.data
    }

    // Not in cache (or expired), fetch from DB
    logger.debug(`[MetricFetcher] Cache miss for device ${deviceId}, fetching from DB`)
    this.pruneCache()

    try {
      const cutoffDate = DateTime.now().minus({ days: historyDays }).toSQL()

      // Optimized query with proper indexing hints
      const metrics = (await db
        .from('metrics')
        .select('collected_at', 'metric_type', 'value', 'metadata')
        .where('device_id', deviceId)
        .andWhere('collected_at', '>=', cutoffDate!)
        .whereIn('metric_type', metricTypes)
        .orderBy('collected_at', 'asc')) as RawMetricRow[]

      if (!metrics.length) {
        logger.warn(`[MetricFetcher] No metrics found for device ${deviceId}`)
        return []
      }

      // Transform and normalize metrics efficiently
      const result = metrics.map((row) => this.normalizeMetric(row))

      // Cache the result
      this.queryCache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
        ttl: this.DEFAULT_CACHE_TTL,
      })

      return result
    } catch (error: any) {
      logger.error(
        `[MetricFetcher] Error fetching metrics for device ${deviceId}: ${error.message}`
      )
      return []
    }
  }

  /**
   * Fetch metrics for multiple devices in parallel (optimized batch query)
   */
  async getMetricsForDevices(
    deviceIds: number[],
    historyDays: number,
    metricTypes: MetricTypeValue[] = [
      MetricType.CPU,
      MetricType.MEMORY,
      MetricType.DISK,
      MetricType.PROCESS_STATS,
      MetricType.NETWORK_IN,
      MetricType.NETWORK_OUT,
    ]
  ): Promise<Map<number, MetricHistory[]>> {
    const results = new Map<number, MetricHistory[]>()

    // Use Promise.allSettled to prevent one failure from blocking others
    const promises = deviceIds.map((id) => this.getMetrics(id, historyDays, metricTypes))

    const settlements = await Promise.allSettled(promises)

    settlements.forEach((settlement, index) => {
      const deviceId = deviceIds[index]
      if (settlement.status === 'fulfilled') {
        results.set(deviceId, settlement.value)
      } else {
        logger.error(
          `[MetricFetcher] Failed to fetch metrics for device ${deviceId}: ${settlement.reason}`
        )
        results.set(deviceId, [])
      }
    })

    return results
  }

  /**
   * Normalizes a single metric row efficiently
   */
  private normalizeMetric(row: RawMetricRow): MetricHistory {
    const metadata =
      typeof row.metadata === 'string' ? this.safeParseJSON(row.metadata) : row.metadata || {}

    const processedValue = normalizeMetricValue(row.metric_type, Number(row.value), metadata)

    return {
      collected_at:
        row.collected_at instanceof Date ? DateTime.fromJSDate(row.collected_at) : row.collected_at,
      metric_type: row.metric_type,
      value: processedValue,
      metadata,
    }
  }

  /**
   * Safe JSON parsing with error handling
   */
  private safeParseJSON(json: string): Record<string, any> {
    try {
      return JSON.parse(json)
    } catch {
      logger.warn(`[MetricFetcher] Failed to parse metadata JSON`)
      return {}
    }
  }

  /**
   * Clear cache for a specific device (useful after model updates)
   */
  clearDeviceCache(deviceId: number): void {
    const keysToDelete: string[] = []

    for (const key of this.queryCache.keys()) {
      if (key.includes(`metrics:${deviceId}`)) {
        keysToDelete.push(key)
      }
    }

    keysToDelete.forEach((key) => this.queryCache.delete(key))
    logger.debug(
      `[MetricFetcher] Cleared ${keysToDelete.length} cache entries for device ${deviceId}`
    )
  }

  /**
   * Clear entire cache
   */
  clearAllCache(): void {
    const size = this.queryCache.size
    this.queryCache.clear()
    logger.debug(`[MetricFetcher] Cleared entire cache (${size} entries)`)
  }

  /**
   * Get cache statistics for monitoring
   */
  getCacheStats(): {
    entriesCount: number
    maxEntries: number
    cacheTTL: number
  } {
    return {
      entriesCount: this.queryCache.size,
      maxEntries: this.MAX_CACHE_ENTRIES,
      cacheTTL: this.DEFAULT_CACHE_TTL,
    }
  }
}

// Export singleton instance
export const metricFetcher = new MetricFetcher()

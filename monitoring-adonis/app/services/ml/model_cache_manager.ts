/**
 * Advanced Model Cache Manager
 * - LRU (Least Recently Used) eviction policy
 * - Memory tracking and estimation
 * - Aggressive optimization for multi-device scenarios
 * - Concurrent access safety
 */

import * as tf from '@tensorflow/tfjs'
import logger from '@adonisjs/core/services/logger'

import { DataScaler } from './data_scaler.js'
import { CacheEntry } from './ml_types.js'

export interface CacheStats {
  totalEntries: number
  totalEstimatedMemory: number
  hitRate: number
  evictionRate: number
}

export interface CacheConfig {
  maxEntries: number
  maxMemoryMB: number
  enableMetrics: boolean
}

export class ModelCacheManager {
  private crashModelCache: Map<string, CacheEntry<tf.LayersModel>> = new Map()
  private aeModelCache: Map<string, CacheEntry<tf.LayersModel>> = new Map()
  private scalerCache: Map<number, CacheEntry<DataScaler>> = new Map()

  private accessOrder: string[] = [] // Track LRU order
  private stats = {
    hits: 0,
    misses: 0,
    evictions: 0,
  }

  private config: CacheConfig = {
    maxEntries: 20,
    maxMemoryMB: 1000,
    enableMetrics: true,
  }

  constructor(config?: Partial<CacheConfig>) {
    if (config) {
      this.config = { ...this.config, ...config }
    }
  }

  /**
   * Update cache configuration at runtime
   */
  setConfig(config: Partial<CacheConfig>): void {
    this.config = { ...this.config, ...config }
    logger.info(`[ModelCacheManager] Configuration updated: ${JSON.stringify(this.config)}`)
  }

  /**
   * Register cache access for LRU tracking
   */
  private recordAccess(cacheKey: string): void {
    // Remove from current position if exists
    const idx = this.accessOrder.indexOf(cacheKey)
    if (idx > -1) {
      this.accessOrder.splice(idx, 1)
    }
    // Add to end (most recently used)
    this.accessOrder.push(cacheKey)
  }

  /**
   * Estimate memory usage of a TensorFlow model
   */
  private estimateModelMemory(model: tf.LayersModel): number {
    try {
      const weights = model.weights
      let totalParams = 0

      for (const weight of weights) {
        const shape: (number | null)[] = weight.shape ?? []
        totalParams += shape.reduce((a: number, b: number | null) => a * (b ?? 1), 1)
      }

      // Assume 4 bytes per float32 parameter
      return (totalParams * 4) / (1024 * 1024) // Convert to MB
    } catch {
      // Fallback estimate
      return 50 // Assume 50MB if we can't calculate
    }
  }

  /**
   * Estimate scaler memory
   */
  private estimateScalerMemory(_scaler: DataScaler): number {
    return 0.05 // Scalers are typically small, ~50KB
  }

  /**
   * Evict least recently used entries if necessary
   */
  private evictIfNecessary(neededMemory: number): void {
    let totalMemory = this.getTotalMemoryUsage()
    const maxMemory = this.config.maxMemoryMB
    const totalEntries = this.crashModelCache.size + this.aeModelCache.size + this.scalerCache.size

    while (
      (totalMemory + neededMemory > maxMemory || totalEntries > this.config.maxEntries) &&
      this.accessOrder.length > 0
    ) {
      // Find and evict least recently used
      const lruKey = this.accessOrder.shift()!
      this.evictByKey(lruKey)

      totalMemory = this.getTotalMemoryUsage()
      this.stats.evictions++

      logger.debug(`[ModelCacheManager] Evicted LRU entry: ${lruKey}`)
    }
  }

  /**
   * Parse device id from cache keys: crash_12 | ae_12 | scaler_12
   */
  private parseDeviceIdFromKey(cacheKey: string): number | null {
    const m = /^(?:crash|ae|scaler)_(\d+)$/.exec(cacheKey)
    return m ? parseInt(m[1], 10) : null
  }

  /**
   * Evict all TF models + scaler for a device so cache stays consistent.
   */
  private evictDeviceBundle(deviceId: number): void {
    const crashKey = `crash_${deviceId}`
    const aeKey = `ae_${deviceId}`
    const scalerKey = `scaler_${deviceId}`

    if (this.crashModelCache.has(crashKey)) {
      this.crashModelCache.get(crashKey)!.data.dispose()
      this.crashModelCache.delete(crashKey)
    }
    if (this.aeModelCache.has(aeKey)) {
      this.aeModelCache.get(aeKey)!.data.dispose()
      this.aeModelCache.delete(aeKey)
    }
    this.scalerCache.delete(deviceId)

    this.accessOrder = this.accessOrder.filter(
      (k) => k !== crashKey && k !== aeKey && k !== scalerKey
    )
  }

  /**
   * Evict by LRU key: always drops the full device bundle for that key.
   */
  private evictByKey(cacheKey: string): void {
    const deviceId = this.parseDeviceIdFromKey(cacheKey)
    if (deviceId === null) {
      logger.warn(`[ModelCacheManager] Unrecognized eviction key: ${cacheKey}`)
      return
    }

    const hadAny =
      this.crashModelCache.has(`crash_${deviceId}`) ||
      this.aeModelCache.has(`ae_${deviceId}`) ||
      this.scalerCache.has(deviceId)

    this.evictDeviceBundle(deviceId)

    if (!hadAny) {
      logger.warn(`[ModelCacheManager] Eviction key had no entries: ${cacheKey}`)
    }
  }

  /**
   * Set crash model in cache with LRU management
   */
  setCrashModel(deviceId: number, model: tf.LayersModel): void {
    const cacheKey = `crash_${deviceId}`
    const memoryNeeded = this.estimateModelMemory(model)

    // Evict if necessary
    this.evictIfNecessary(memoryNeeded)

    // Store in cache
    this.crashModelCache.set(cacheKey, {
      data: model,
      metadata: {
        lastAccessTime: Date.now(),
        accessCount: 1,
        memoryEstimate: memoryNeeded,
      },
    })

    this.recordAccess(cacheKey)
  }

  /**
   * Get crash model from cache with statistics
   */
  getCrashModel(deviceId: number): tf.LayersModel | null {
    const cacheKey = `crash_${deviceId}`
    const entry = this.crashModelCache.get(cacheKey)

    if (entry) {
      entry.metadata.accessCount++
      entry.metadata.lastAccessTime = Date.now()
      this.recordAccess(cacheKey)
      this.stats.hits++
      return entry.data
    }

    this.stats.misses++
    return null
  }

  /**
   * Set AE model in cache
   */
  setAEModel(deviceId: number, model: tf.LayersModel): void {
    const cacheKey = `ae_${deviceId}`
    const memoryNeeded = this.estimateModelMemory(model)

    this.evictIfNecessary(memoryNeeded)

    this.aeModelCache.set(cacheKey, {
      data: model,
      metadata: {
        lastAccessTime: Date.now(),
        accessCount: 1,
        memoryEstimate: memoryNeeded,
      },
    })

    this.recordAccess(cacheKey)
  }

  /**
   * Get AE model from cache
   */
  getAEModel(deviceId: number): tf.LayersModel | null {
    const cacheKey = `ae_${deviceId}`
    const entry = this.aeModelCache.get(cacheKey)

    if (entry) {
      entry.metadata.accessCount++
      entry.metadata.lastAccessTime = Date.now()
      this.recordAccess(cacheKey)
      this.stats.hits++
      return entry.data
    }

    this.stats.misses++
    return null
  }

  /**
   * Set scaler in cache
   */
  setScaler(deviceId: number, scaler: DataScaler): void {
    const memoryNeeded = this.estimateScalerMemory(scaler)
    this.evictIfNecessary(memoryNeeded)

    this.scalerCache.set(deviceId, {
      data: scaler,
      metadata: {
        lastAccessTime: Date.now(),
        accessCount: 1,
        memoryEstimate: memoryNeeded,
      },
    })

    this.recordAccess(`scaler_${deviceId}`)
  }

  /**
   * Get scaler from cache
   */
  getScaler(deviceId: number): DataScaler | null {
    const entry = this.scalerCache.get(deviceId)

    if (entry) {
      entry.metadata.accessCount++
      entry.metadata.lastAccessTime = Date.now()
      this.recordAccess(`scaler_${deviceId}`)
      this.stats.hits++
      return entry.data
    }

    this.stats.misses++
    return null
  }

  /**
   * Clear cache for a specific device
   */
  clearDevice(deviceId: number): void {
    this.evictDeviceBundle(deviceId)
    logger.debug(`[ModelCacheManager] Cleared all cache for device ${deviceId}`)
  }

  /**
   * Clear entire cache and dispose resources
   */
  clearAll(): void {
    // Dispose all models
    for (const entry of this.crashModelCache.values()) {
      entry.data.dispose()
    }
    for (const entry of this.aeModelCache.values()) {
      entry.data.dispose()
    }

    this.crashModelCache.clear()
    this.aeModelCache.clear()
    this.scalerCache.clear()
    this.accessOrder = []

    logger.info(`[ModelCacheManager] Cleared entire cache`)
  }

  /**
   * Get cache statistics for monitoring
   */
  getStats(): CacheStats {
    return {
      totalEntries: this.crashModelCache.size + this.aeModelCache.size + this.scalerCache.size,
      totalEstimatedMemory: this.getTotalMemoryUsage(),
      hitRate: this.stats.hits / (this.stats.hits + this.stats.misses) || 0,
      evictionRate: this.stats.evictions,
    }
  }

  /**
   * Calculate total memory usage
   */
  private getTotalMemoryUsage(): number {
    let total = 0

    for (const entry of this.crashModelCache.values()) {
      total += entry.metadata.memoryEstimate
    }
    for (const entry of this.aeModelCache.values()) {
      total += entry.metadata.memoryEstimate
    }
    for (const entry of this.scalerCache.values()) {
      total += entry.metadata.memoryEstimate
    }

    return total
  }

  /**
   * Get detailed cache info for debugging
   */
  getDetailedInfo(): {
    crashModels: Array<{ deviceId: number; accessCount: number; memoryMB: number }>
    aeModels: Array<{ deviceId: number; accessCount: number; memoryMB: number }>
    scalers: Array<{ deviceId: number; accessCount: number }>
  } {
    const crashModels = Array.from(this.crashModelCache.entries()).map(([key, entry]) => ({
      deviceId: parseInt(key.split('_')[1]),
      accessCount: entry.metadata.accessCount,
      memoryMB: entry.metadata.memoryEstimate,
    }))

    const aeModels = Array.from(this.aeModelCache.entries()).map(([key, entry]) => ({
      deviceId: parseInt(key.split('_')[1]),
      accessCount: entry.metadata.accessCount,
      memoryMB: entry.metadata.memoryEstimate,
    }))

    const scalers = Array.from(this.scalerCache.entries()).map(([deviceId, entry]) => ({
      deviceId,
      accessCount: entry.metadata.accessCount,
    }))

    return { crashModels, aeModels, scalers }
  }
}

// Export singleton
export const modelCacheManager = new ModelCacheManager()

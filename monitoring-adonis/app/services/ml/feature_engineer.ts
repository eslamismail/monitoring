/**
 * Advanced Feature Engineering Module
 * - Centralized feature extraction and calculation
 * - Improved type safety
 * - Better performance through batch calculations
 * - Enhanced documentation and testing capability
 */

import {
  SequenceFeatures,
  LatestMetricsMap,
  ProcessStats,
  DeviceSpecs,
  TimeFeaturesInput,
  DiskPartition,
} from './ml_types.js'
import { MetricType } from '../../enums/metric_type.js'
import { normalizeMetricValue } from './ml_helpers.js'
import { mlConfig } from '../../../config/ml.js'

export class FeatureEngineer {
  /**
   * Extract time-based features (sin/cos encoding for cyclicality)
   */
  static extractTimeFeatures(date: Date = new Date()): TimeFeaturesInput {
    const hours = date.getHours()
    const dayOfWeek = date.getDay()

    const hourRad = (2 * Math.PI * hours) / 24
    const dayRad = (2 * Math.PI * dayOfWeek) / 7

    // Saudi Arabia Weekend logic: Friday (5) and Saturday (6)
    const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 ? 1 : 0

    return {
      hourSin: Math.sin(hourRad),
      hourCos: Math.cos(hourRad),
      dayOfWeekSin: Math.sin(dayRad),
      dayOfWeekCos: Math.cos(dayRad),
      isWeekend,
    }
  }

  /**
   * Extract CPU feature with validation
   */
  static extractCpu(latestMetrics: LatestMetricsMap): number {
    const cpu = latestMetrics.cpu?.value
    if (cpu === undefined || cpu === null) {
      return mlConfig.defaults.cpu
    }

    const numCpu = Number(cpu)
    return isNaN(numCpu) ? mlConfig.defaults.cpu : Math.max(0, Math.min(100, numCpu))
  }

  /**
   * Extract memory feature with validation
   */
  static extractMemory(latestMetrics: LatestMetricsMap): number {
    if (!latestMetrics.memory) {
      return mlConfig.defaults.memory
    }

    const value = Number(latestMetrics.memory.value)
    const normalized = normalizeMetricValue(MetricType.MEMORY, value, latestMetrics.memory.metadata)

    return Math.max(0, Math.min(100, normalized))
  }

  /**
   * Extract disk feature with averaging across partitions
   */
  static extractDisk(latestMetrics: LatestMetricsMap): number {
    if (!latestMetrics.disk) {
      return mlConfig.defaults.disk
    }

    const diskPartitions = Object.values(latestMetrics.disk) as DiskPartition[]
    if (diskPartitions.length === 0) {
      return mlConfig.defaults.disk
    }

    let percentSum = 0
    let count = 0

    for (const part of diskPartitions) {
      const normalized = normalizeMetricValue(MetricType.DISK, part.value, part.metadata)
      percentSum += normalized
      count++
    }

    const avg = count > 0 ? percentSum / count : mlConfig.defaults.disk
    return Math.max(0, Math.min(100, avg))
  }

  /**
   * Extract process statistics with safe defaults
   */
  static extractProcessStats(latestMetrics: LatestMetricsMap): {
    procCount: number
    maxCpuProc: number
    maxMemProc: number
  } {
    const procStats: ProcessStats | undefined = latestMetrics[MetricType.PROCESS_STATS]

    return {
      procCount: procStats?.value ? Number(procStats.value) : mlConfig.defaults.procs,
      maxCpuProc: procStats?.metadata?.max_cpu || mlConfig.defaults.maxCpuProc,
      maxMemProc: procStats?.metadata?.max_mem || mlConfig.defaults.maxMemProc,
    }
  }

  /**
   * Extract network features with divisor adjustment
   */
  static extractNetwork(
    latestMetrics: LatestMetricsMap,
    divisor: number = mlConfig.defaults.netDivisor || 1048576
  ): {
    netIn: number
    netOut: number
  } {
    const netIn =
      (Number(latestMetrics[MetricType.NETWORK_IN]?.value) || mlConfig.defaults.networkIn) / divisor
    const netOut =
      (Number(latestMetrics[MetricType.NETWORK_OUT]?.value) || mlConfig.defaults.networkOut) /
      divisor

    return {
      netIn: Math.max(0, netIn),
      netOut: Math.max(0, netOut),
    }
  }

  /**
   * Build complete feature vector for model prediction
   * Generates all 24 features needed by LSTM
   */
  static buildSequenceFeatures(
    latestMetrics: LatestMetricsMap,
    specs: DeviceSpecs,
    forecastedValues: {
      forecastCpu: number
      forecastMem: number
      forecastNetIn: number
      forecastNetOut: number
    },
    lagValues: {
      cpuLag1: number
      cpuLag2: number
      memLag1: number
      memLag2: number
    },
    advanced: {
      volatility: number
      uptime: number
    }
  ): SequenceFeatures {
    // Extract individual features
    const cpu = this.extractCpu(latestMetrics)
    const memory = this.extractMemory(latestMetrics)
    const disk = this.extractDisk(latestMetrics)
    const { procCount, maxCpuProc, maxMemProc } = this.extractProcessStats(latestMetrics)
    const { netIn, netOut } = this.extractNetwork(latestMetrics)
    const timeFeatures = this.extractTimeFeatures()

    // Calculate differences
    const cpuDiff = cpu - forecastedValues.forecastCpu

    // Combine all features
    return {
      cpu,
      memory,
      disk,
      procs: procCount,
      maxCP: maxCpuProc,
      maxMP: maxMemProc,
      netIn,
      netOut,
      forecastCpu: forecastedValues.forecastCpu,
      forecastMem: forecastedValues.forecastMem,
      forecastNetIn: forecastedValues.forecastNetIn,
      forecastNetOut: forecastedValues.forecastNetOut,
      cpuLag1: lagValues.cpuLag1,
      cpuLag2: lagValues.cpuLag2,
      memLag1: lagValues.memLag1,
      memLag2: lagValues.memLag2,
      cpuDiff,
      ...timeFeatures,
      volatility: advanced.volatility,
      uptime: advanced.uptime,
      storage_total_gb: specs.storage_total_gb,
      cpu_cores: specs.cpu_cores,
      ram_total_gb: specs.ram_total_gb,
    }
  }

  /**
   * Convert sequence features to array format for model input
   */
  static featureToArray(features: SequenceFeatures): number[] {
    return [
      features.cpu,
      features.memory,
      features.disk,
      features.procs,
      features.maxCP,
      features.maxMP,
      features.netIn,
      features.netOut,
      features.forecastCpu,
      features.forecastMem,
      features.forecastNetIn,
      features.forecastNetOut,
      features.cpuLag1,
      features.cpuLag2,
      features.memLag1,
      features.memLag2,
      features.cpuDiff,
      features.hourSin,
      features.hourCos,
      features.dayOfWeekSin || 0,
      features.dayOfWeekCos || 0,
      features.isWeekend || 0,
      features.volatility || 0,
      features.uptime || 0,
      features.storage_total_gb,
      features.cpu_cores,
      features.ram_total_gb,
    ]
  }

  /**
   * Validate feature values are within reasonable bounds
   */
  static validateFeatures(features: SequenceFeatures): {
    isValid: boolean
    issues: string[]
  } {
    const issues: string[] = []

    // Check percentage-based features
    if (features.cpu < 0 || features.cpu > 100) {
      issues.push(`CPU out of bounds: ${features.cpu}`)
    }
    if (features.memory < 0 || features.memory > 100) {
      issues.push(`Memory out of bounds: ${features.memory}`)
    }
    if (features.disk < 0 || features.disk > 100) {
      issues.push(`Disk out of bounds: ${features.disk}`)
    }

    // Check non-negative features
    const nonNegativeFields = [
      'procs',
      'maxCP',
      'maxMP',
      'netIn',
      'netOut',
      'forecastCpu',
      'forecastMem',
      'storage_total_gb',
      'cpu_cores',
      'ram_total_gb',
    ]

    for (const field of nonNegativeFields) {
      const value = features[field as keyof SequenceFeatures]
      if (typeof value === 'number' && value < 0) {
        issues.push(`${field} is negative: ${value}`)
      }
    }

    // Check trigonometric bounds (should be in [-1, 1])
    const trigFields = ['hourSin', 'hourCos', 'dayOfWeekSin', 'dayOfWeekCos']
    for (const field of trigFields) {
      const value = features[field as keyof SequenceFeatures]
      if (typeof value === 'number' && (value < -1.1 || value > 1.1)) {
        issues.push(`${field} out of trig bounds: ${value}`)
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
    }
  }

  /**
   * Calculate stress index based on current features
   */
  static calculateStressIndex(features: SequenceFeatures): number {
    const cpuWeight = mlConfig.longevity.stressCpuWeight || 0.05
    const memWeight = mlConfig.longevity.stressMemWeight || 0.05
    const diskWeight = mlConfig.longevity.stressDiskWeight || 0.02
    const procWeight = mlConfig.longevity.stressProcsWeight || 0.005
    const netWeight = mlConfig.longevity.stressNetWeight || 0.02

    const stress =
      1 +
      (features.forecastCpu || 0) * cpuWeight +
      (features.forecastMem || 0) * memWeight +
      (features.disk || 0) * diskWeight +
      (features.procs || 0) * procWeight +
      ((features.netIn || 0) + (features.netOut || 0)) * netWeight

    return Math.max(0.1, stress) // Prevent division by zero
  }

  /**
   * Calculate impact contribution of each resource
   */
  static calculateImpactContribution(features: SequenceFeatures): {
    cpuImpact: number
    memImpact: number
    diskImpact: number
    netImpact: number
    totalImpact: number
  } {
    const cpuImpact = (features.forecastCpu || 0) * (mlConfig.longevity.stressCpuWeight || 0.05)
    const memImpact = (features.forecastMem || 0) * (mlConfig.longevity.stressMemWeight || 0.05)
    const diskImpact = (features.disk || 0) * (mlConfig.longevity.stressDiskWeight || 0.02)
    const netImpact =
      ((features.netIn || 0) + (features.netOut || 0)) *
      (mlConfig.longevity.stressNetWeight || 0.02)

    return {
      cpuImpact,
      memImpact,
      diskImpact,
      netImpact,
      totalImpact: cpuImpact + memImpact + diskImpact + netImpact,
    }
  }

  /**
   * Check if features are in critical state
   */
  static isCriticalState(features: SequenceFeatures): {
    isCritical: boolean
    criticalResources: string[]
  } {
    const criticalCpu = mlConfig.longevity.criticalCpuThreshold || 85
    const criticalMem = mlConfig.longevity.criticalMemThreshold || 85
    const criticalDisk = mlConfig.longevity.criticalDiskThreshold || 95

    const criticalResources: string[] = []

    if (features.forecastCpu > criticalCpu) criticalResources.push('CPU')
    if (features.forecastMem > criticalMem) criticalResources.push('Memory')
    if (features.disk > criticalDisk) criticalResources.push('Disk')

    return {
      isCritical: criticalResources.length > 0,
      criticalResources,
    }
  }
}

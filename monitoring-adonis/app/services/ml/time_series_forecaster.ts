/**
 * Optimized Time Series Forecasting Module
 * - Extracts forecasting logic for better maintainability
 * - Improves performance through efficient filtering and caching
 * - Provides consistent forecasting across different metric types
 */

import { DoubleExponentialSmoothing } from './double_exponential_smoothing.js'
import { MetricHistory, TimeSeriesData, ForecastedValues } from './ml_types.js'
import { MetricType } from '../../enums/metric_type.js'
import { mlConfig } from '../../../config/ml.js'
import { ConfidenceScorer } from './confidence_scorer.js'

export class TimeSeriesForecaster {
  /**
   * One pass: build time series arrays for all requested metric types.
   */
  private extractTimeSeriesByType(
    metrics: MetricHistory[],
    metricTypes: string[]
  ): Map<string, TimeSeriesData> {
    const out = new Map<string, TimeSeriesData>()
    for (const t of metricTypes) {
      out.set(t, { timestamps: [], values: [] })
    }

    for (const metric of metrics) {
      const bucket = out.get(metric.metric_type)
      if (!bucket) continue

      const timestamp = this.normalizeTimestamp(metric.collected_at)
      if (timestamp < 0) continue

      bucket.timestamps.push(timestamp)
      bucket.values.push(Number(metric.value))
    }

    return out
  }

  /**
   * Convert various timestamp formats to milliseconds
   */
  private normalizeTimestamp(timestamp: any): number {
    if (typeof timestamp === 'number') {
      return timestamp
    }

    if (typeof timestamp === 'string') {
      try {
        return new Date(timestamp).getTime()
      } catch {
        return -1
      }
    }

    if (timestamp?.toMillis) {
      return timestamp.toMillis()
    }

    return -1
  }

  /**
   * Get lag values efficiently from already-sorted history
   */
  private getLagValues(
    sortedMetrics: MetricHistory[],
    metricType: string,
    currentValue: number,
    lagCount: number = 2
  ): number[] {
    const lags: number[] = []

    // Filter to get metrics of the target type
    const filteredMetrics = sortedMetrics.filter((m) => m.metric_type === metricType)

    // Get the last N values in reverse order
    for (let i = 0; i < lagCount; i++) {
      if (filteredMetrics.length > i) {
        lags.push(Number(filteredMetrics[filteredMetrics.length - 1 - i].value))
      } else {
        // Fallback to current value if not enough history
        lags.push(currentValue)
      }
    }

    return lags
  }

  /**
   * Forecast all metrics in one efficient pass
   */
  forecastMetrics(
    metrics: MetricHistory[],
    currentValues: {
      cpu: number
      memory: number
      netIn: number
      netOut: number
    },
    minHistorySize: number = mlConfig.data.minHistoryForForecast
  ): ForecastedValues {
    // Default to current values
    const defaults: ForecastedValues = {
      forecastCpu: currentValues.cpu,
      forecastMem: currentValues.memory,
      forecastNetIn: currentValues.netIn,
      forecastNetOut: currentValues.netOut,
    }

    // Skip forecasting if not enough data
    if (metrics.length < minHistorySize) {
      return defaults
    }

    try {
      const byType = this.extractTimeSeriesByType(metrics, [
        MetricType.CPU,
        MetricType.MEMORY,
        MetricType.NETWORK_IN,
        MetricType.NETWORK_OUT,
      ])

      const forecastSteps = mlConfig.smoothing.forecastSteps || 1

      const cpuData = byType.get(MetricType.CPU)!
      const memData = byType.get(MetricType.MEMORY)!
      const netInData = byType.get(MetricType.NETWORK_IN)!
      const netOutData = byType.get(MetricType.NETWORK_OUT)!

      if (cpuData.values.length > 0) {
        const cpuTS = new DoubleExponentialSmoothing()
        cpuTS.fit(cpuData.values)
        defaults.forecastCpu = this.clampValue(cpuTS.predict(forecastSteps), 0, 100)
      }

      if (memData.values.length > 0) {
        const memTS = new DoubleExponentialSmoothing()
        memTS.fit(memData.values)
        defaults.forecastMem = this.clampValue(memTS.predict(forecastSteps), 0, 100)
      }

      if (netInData.values.length > 0) {
        const netInTS = new DoubleExponentialSmoothing()
        netInTS.fit(netInData.values)
        defaults.forecastNetIn = Math.max(0, netInTS.predict(forecastSteps))
      }

      if (netOutData.values.length > 0) {
        const netOutTS = new DoubleExponentialSmoothing()
        netOutTS.fit(netOutData.values)
        defaults.forecastNetOut = Math.max(0, netOutTS.predict(forecastSteps))
      }

      return defaults
    } catch (error: any) {
      // Graceful fallback to current values on any forecasting error
      return defaults
    }
  }

  /**
   * Calculate lag features efficiently
   */
  calculateLags(
    sortedMetrics: MetricHistory[],
    currentCpu: number,
    currentMemory: number
  ): {
    cpuLag1: number
    cpuLag2: number
    memLag1: number
    memLag2: number
  } {
    const cpuLags = this.getLagValues(sortedMetrics, MetricType.CPU, currentCpu, 2)
    const memLags = this.getLagValues(sortedMetrics, MetricType.MEMORY, currentMemory, 2)

    return {
      cpuLag1: cpuLags[0] || currentCpu,
      cpuLag2: cpuLags[1] || cpuLags[0] || currentCpu,
      memLag1: memLags[0] || currentMemory,
      memLag2: memLags[1] || memLags[0] || currentMemory,
    }
  }

  /**
   * Utility: Clamp a value between min and max
   */
  private clampValue(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value))
  }

  /**
   * Batch calculate forecasts for multiple metric profiles
   */
  forecastMultiple(
    metrics: MetricHistory[],
    currentValuesArray: Array<{
      cpu: number
      memory: number
      netIn: number
      netOut: number
    }>
  ): ForecastedValues[] {
    return currentValuesArray.map((values) => this.forecastMetrics(metrics, values))
  }

  /**
   * Get confidence score based on data volume
   */
  getForecastingConfidence(metricsCount: number): number {
    return ConfidenceScorer.forecastingConfidence(metricsCount)
  }
}

// Export singleton
export const forecaster = new TimeSeriesForecaster()

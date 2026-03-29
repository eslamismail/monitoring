/**
 * Advanced Anomaly Detection Module
 * - Encapsulates anomaly detection logic
 * - Provides multiple anomaly scoring methods
 * - Feature-level anomaly analysis
 * - Dynamic baseline learning
 */

import { AnomalyContext, FeatureCategory, SequenceFeatures } from './ml_types.js'
import { mlConfig } from '../../../config/ml.js'

export class AnomalyDetector {
  /**
   * Calculate reconstruction error from autoencoder with feature weighting
   */
  static calculateReconstructionError(
    originalData: Float32Array,
    reconstructedData: Float32Array,
    featureCount: number = 27
  ): number {
    if (originalData.length === 0) return 0

    let totalWeight = 0
    let weightedSumSqDiff = 0

    // Feature weighting: Give more importance to CPU, Memory, and Volatility
    // These weights should ideally match the feature array structure
    for (let i = 0; i < originalData.length; i++) {
      const featureIdx = i % featureCount
      let weight = 1.0

      // Identify critical features (CPU=0, Memory=1, Volatility=22)
      if (featureIdx === 0 || featureIdx === 1 || featureIdx === 22) {
        weight = 1.5
      } else if (featureIdx === 4 || featureIdx === 5 || featureIdx === 8 || featureIdx === 9) {
        // Boost forecasted and max values too as they are indicators of stress
        weight = 1.2
      }

      const val1 = originalData[i]
      const val2 = reconstructedData[i]

      // Skip NaN values to prevent corruption
      if (isNaN(val1) || isNaN(val2)) continue

      const diff = val1 - val2
      weightedSumSqDiff += diff * diff * weight
      totalWeight += weight
    }

    if (totalWeight === 0) return 0
    const error = weightedSumSqDiff / totalWeight

    return isNaN(error) || !Number.isFinite(error) ? 100 : error
  }

  /**
   * Perform per-feature reconstruction error analysis
   * Returns error for each of the 24 input features
   */
  static analyzeFeatureErrors(
    originalData: Float32Array,
    reconstructedData: Float32Array,
    windowSize: number = 24,
    featureCount: number = 27
  ): Float32Array {
    const featureErrors = new Float32Array(featureCount)

    // Sum errors across the window for each feature
    for (let w = 0; w < windowSize; w++) {
      for (let f = 0; f < featureCount; f++) {
        const idx = w * featureCount + f
        if (idx < originalData.length) {
          const diff = originalData[idx] - reconstructedData[idx]
          featureErrors[f] += diff * diff
        }
      }
    }

    // Normalize
    for (let f = 0; f < featureCount; f++) {
      featureErrors[f] = featureErrors[f] / windowSize
    }

    return featureErrors
  }

  /**
   * Define feature categories for grouped analysis
   */
  private static readonly FEATURE_CATEGORIES: Record<string, FeatureCategory> = {
    'CPU Activity': {
      name: 'CPU Activity',
      featureIndices: [0, 4, 8, 12, 13, 16, 22], // cpu, maxCP, forecastCpu, cpuLag1, cpuLag2, cpuDiff, volatility
    },
    'Memory Usage': {
      name: 'Memory Usage',
      featureIndices: [1, 5, 9, 14, 15], // memory, maxMP, forecastMem, memLag1, memLag2
    },
    'Disk Usage': {
      name: 'Disk Usage',
      featureIndices: [2, 24], // disk, storage_total_gb
    },
    'Network Traffic': {
      name: 'Network Traffic',
      featureIndices: [6, 7, 10, 11], // netIn, netOut, forecastNetIn, forecastNetOut
    },
    'System Load': {
      name: 'System Load',
      featureIndices: [3, 23, 25, 26], // procs, uptime, cpu_cores, ram_total_gb
    },
    'Time Patterns': {
      name: 'Time Patterns',
      featureIndices: [17, 18, 19, 20, 21], // hourSin, hourCos, dayOfWeekSin, dayOfWeekCos, isWeekend
    },
  }

  /**
   * Calculate category-level anomaly scores
   */
  static analyzeCategoryAnomalies(featureErrors: Float32Array): {
    categoryErrors: Record<string, number>
    topCategory: string
    maxError: number
  } {
    const categoryErrors: Record<string, number> = {}
    let maxError = 0
    let topCategory = 'Internal Pattern Shift'

    for (const [name, category] of Object.entries(this.FEATURE_CATEGORIES)) {
      const avgError =
        category.featureIndices.reduce((sum, idx) => sum + featureErrors[idx], 0) /
        category.featureIndices.length
      categoryErrors[name] = avgError

      if (avgError > maxError) {
        maxError = avgError
        topCategory = name
      }
    }

    return { categoryErrors, topCategory, maxError }
  }

  /**
   * Detect baseline anomalies using hourly profiles
   */
  static detectBaselineAnomaly(
    reconstructionError: number,
    hourlyProfile: Record<number, number>,
    currentHour: number,
    baselineMultiplier: number = 2.5
  ): {
    isBaselineAnomaly: boolean
    expectedError: number
    deviation: number
  } {
    const validationThreshold = mlConfig.validation?.threshold || 0.1
    const expectedError = hourlyProfile[currentHour] ?? validationThreshold

    const isBaselineAnomaly = reconstructionError > expectedError * baselineMultiplier
    const deviation = reconstructionError - expectedError

    return {
      isBaselineAnomaly,
      expectedError,
      deviation,
    }
  }

  /**
   * Detect global anomalies using absolute threshold
   */
  static detectGlobalAnomaly(
    reconstructionError: number,
    threshold: number = mlConfig.validation?.threshold || 0.15
  ): boolean {
    return reconstructionError > threshold
  }

  /**
   * Integrated anomaly detection combining multiple signals
   */
  static detectAnomaly(context: AnomalyContext): {
    isAnomaly: boolean
    anomalyScore: number
    anomalyType: 'baseline' | 'global' | 'none'
    severityLevel: 'critical' | 'high' | 'medium' | 'low'
    explanation: string
  } {
    const { reconstructionError, profileData, expectedError } = context

    // Check baseline anomaly
    const now = new Date()
    const baselineResult = this.detectBaselineAnomaly(
      reconstructionError,
      profileData,
      now.getHours(),
      2.5
    )

    // Check global anomaly
    const isGlobalAnomaly = this.detectGlobalAnomaly(reconstructionError)

    // Determine anomaly status
    const isAnomaly = baselineResult.isBaselineAnomaly || isGlobalAnomaly
    const anomalyType = baselineResult.isBaselineAnomaly
      ? 'baseline'
      : isGlobalAnomaly
        ? 'global'
        : 'none'

    // Calculate anomaly score (0-1)
    let anomalyScore = 0
    let explanation = 'Normal'

    if (!isAnomaly) {
      anomalyScore = Math.min(1, reconstructionError / (expectedError * 2))
      explanation = 'No anomaly detected'
    } else if (baselineResult.isBaselineAnomaly) {
      // Baseline anomaly: deviation from hourly pattern
      anomalyScore = Math.min(1, (baselineResult.deviation / expectedError) * 0.3)
      explanation = `Baseline anomaly: ${(baselineResult.deviation * 100).toFixed(1)}% deviation from hourly pattern`
    } else {
      // Global anomaly: exceeds absolute threshold
      anomalyScore = Math.min(1, reconstructionError / 0.5)
      explanation = `Global anomaly: reconstruction error at ${(reconstructionError * 100).toFixed(2)}%`
    }

    // Determine severity level
    let severityLevel: 'critical' | 'high' | 'medium' | 'low' = 'low'
    if (anomalyScore > 0.85) severityLevel = 'critical'
    else if (anomalyScore > 0.7) severityLevel = 'high'
    else if (anomalyScore > 0.5) severityLevel = 'medium'

    return {
      isAnomaly,
      anomalyScore,
      anomalyType,
      severityLevel,
      explanation,
    }
  }

  /**
   * Update hourly baseline profile with new error data
   */
  static updateProfile(
    currentProfile: Record<number, number>,
    hour: number,
    newError: number,
    emaAlpha: number = 0.01,
    maxMultiplier: number = 5
  ): Record<number, number> {
    const validationThreshold = mlConfig.validation?.threshold || 0.15
    const cappedError = Math.min(newError, validationThreshold * maxMultiplier)

    const currentAvg = currentProfile[hour] ?? cappedError
    const updatedProfile = { ...currentProfile }
    updatedProfile[hour] = currentAvg * (1 - emaAlpha) + cappedError * emaAlpha

    return updatedProfile
  }

  /**
   * Detect consecutive anomalies and escalation
   */
  static analyzeAnomalyEscalation(
    currentScore: number,
    consecutiveAnomalies: number,
    escalationThreshold: number = 3
  ): {
    isEscalating: boolean
    escalationLevel: number
    shouldTriggerAlerts: boolean
    suggestedAction: string
  } {
    const isEscalating = consecutiveAnomalies >= escalationThreshold
    const escalationLevel = Math.min(5, Math.floor(consecutiveAnomalies / escalationThreshold))

    const shouldTriggerAlerts = isEscalating || currentScore > 0.85

    let suggestedAction = 'Monitor'
    if (shouldTriggerAlerts && escalationLevel >= 3) {
      suggestedAction = 'Investigate - potential system failure'
    } else if (shouldTriggerAlerts && escalationLevel >= 2) {
      suggestedAction = 'Review system health - anomalies detected'
    } else if (shouldTriggerAlerts) {
      suggestedAction = 'Check system status'
    }

    return {
      isEscalating,
      escalationLevel,
      shouldTriggerAlerts,
      suggestedAction,
    }
  }

  /**
   * Intelligent anomaly validation considering multiple factors
   */
  static validateAnomalyContext(
    reconstructionError: number,
    _anomalyScore: number,
    features: SequenceFeatures,
    daysOfData: number
  ): {
    isValid: boolean
    confidence: number
    caveats: string[]
  } {
    const caveats: string[] = []
    let confidence = 1.0

    // Check if we have enough data
    if (daysOfData < 7) {
      caveats.push('Limited historical data (<7 days)')
      confidence *= 0.6
    }

    // Check for extreme values that might indicate measurement errors
    if (features.cpu > 100 || features.memory > 100) {
      caveats.push('Feature values out of bounds')
      confidence *= 0.7
    }

    // Check if network values are suspiciously high
    if (features.netIn + features.netOut > 10000) {
      caveats.push('Unusually high network traffic - may indicate measurement error')
      confidence *= 0.8
    }

    // Check if reconstruction error is extreme
    if (reconstructionError > 10) {
      caveats.push('Extreme reconstruction error - model may be inadequate')
      confidence *= 0.6
    }

    return {
      isValid: confidence > 0.5,
      confidence: Math.max(0, Math.min(1, confidence)),
      caveats,
    }
  }
}

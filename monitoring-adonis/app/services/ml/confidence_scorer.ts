/**
 * Confidence & Quality Scoring Module
 * - Unified confidence calculation
 * - Quality assessment
 * - Data validity checking
 * - Prediction reliability metrics
 */

import { mlConfig } from '../../../config/ml.js'

export interface ConfidenceFactors {
  dataAgeWeight: number
  stabilityFactor: number
  anomalyPenalty: number
  validationMultiplier: number
}

export interface QualityAssessment {
  confidenceScore: number
  qualityLabel: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR'
  qualityMessage: string
  factors: ConfidenceFactors
}

export class ConfidenceScorer {
  /**
   * Calculate data age weight using logistic growth
   * Goal: 50% @ 5d, 85% @ 14d, 95% @ 21d
   */
  static calculateDataAgeWeight(daysOfData: number): number {
    if (isNaN(daysOfData)) return 0
    const maxDays = 21
    const logisticGrowth = daysOfData / maxDays
    return Math.min(1, Math.max(0, logisticGrowth))
  }

  /**
   * Calculate stability factor based on reconstruction error
   * Lower error = higher stability
   */
  static calculateStabilityFactor(
    reconstructionError: number,
    threshold: number = mlConfig.validation?.threshold || 0.1
  ): number {
    if (isNaN(reconstructionError)) return 0.5
    if (reconstructionError < threshold) {
      return 1.1 // Slight boost for stable data
    }

    // Penalize higher errors
    return Math.max(0.5, 1 - reconstructionError / (threshold * 2 || 0.1))
  }

  /**
   * Calculate penalty for anomalies
   * Higher anomaly score = lower confidence
   */
  static calculateAnomalyPenalty(
    isValidated: boolean,
    reconstructionError: number,
    anomalyScore: number = 0,
    threshold: number = mlConfig.validation?.threshold || 0.15
  ): number {
    if (isNaN(anomalyScore)) anomalyScore = 0
    if (isNaN(reconstructionError)) reconstructionError = threshold

    if (isValidated && reconstructionError <= threshold) {
      return 1.0 // No penalty
    }

    let penalty = 1.0

    // Penalize based on anomaly score
    if (anomalyScore > 0.5) {
      const severity = Math.min(0.5, anomalyScore - 0.5)
      penalty *= 1 - severity
    }

    return isNaN(penalty) ? 0.5 : penalty
  }

  /**
   * Calculate model validation multiplier
   * Based on whether anomaly detection passed
   */
  static calculateValidationMultiplier(
    isValidated: boolean,
    reconstructionError: number,
    threshold: number = mlConfig.validation?.threshold || 0.15
  ): number {
    if (isNaN(reconstructionError)) return 0.7
    if (isValidated && reconstructionError <= threshold) {
      return 1.1 // Slight boost for passing validation
    }

    if (reconstructionError > (threshold * 2 || 0.3)) {
      return 0.7 // Significant penalty for severe deviation
    }

    return 1.0
  }

  /**
   * Calculate comprehensive confidence score (0-100)
   */
  static calculateConfidenceScore(
    daysOfData: number,
    reconstructionError: number,
    isValidated: boolean,
    anomalyScore: number = 0
  ): number {
    // Start from baseline
    let baseConfidence = 20

    // Apply weights
    const dataAgeWeight = this.calculateDataAgeWeight(daysOfData)
    const stabilityFactor = this.calculateStabilityFactor(reconstructionError)
    const anomalyPenalty = this.calculateAnomalyPenalty(
      isValidated,
      reconstructionError,
      anomalyScore
    )
    const validationMultiplier = this.calculateValidationMultiplier(
      isValidated,
      reconstructionError
    )

    // Calculate final score
    let score = baseConfidence + (isNaN(dataAgeWeight) ? 0 : dataAgeWeight) * 75
    score *= isNaN(stabilityFactor) ? 1 : stabilityFactor
    score *= isNaN(anomalyPenalty) ? 1 : anomalyPenalty
    score *= isNaN(validationMultiplier) ? 1 : validationMultiplier

    // Clamp to [5, 95]
    const finalScore = isNaN(score) ? 10 : score
    return Math.min(95, Math.max(5, finalScore))
  }

  /**
   * Transform confidence score to quality label
   */
  static scoreToQualityLabel(score: number): 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR' {
    if (score > 70) return 'EXCELLENT'
    if (score > 45) return 'GOOD'
    if (score > 20) return 'FAIR'
    return 'POOR'
  }

  /**
   * Generate quality assessment message
   */
  static generateQualityMessage(
    confidenceScore: number,
    daysOfData: number,
    isValidated: boolean,
    reconstructionError: number
  ): string {
    const threshold = mlConfig.validation?.threshold || 0.15

    // Learning phase
    if (confidenceScore < 25 || daysOfData < 3) {
      return 'Learning Phase: Model is establishing baseline patterns. Trust will increase after 72 hours of stable data.'
    }

    // Anomaly detected
    if (!isValidated || reconstructionError > threshold) {
      return 'Anomaly Detected: System behavior has deviated from baseline. Monitor closely.'
    }

    // Building confidence
    if (confidenceScore < 50) {
      return 'Building Confidence: Model gaining expertise. Predictions improving with more data.'
    }

    // Good confidence
    if (confidenceScore < 70) {
      return 'Reliable Predictions: Model has sufficient data and stability.'
    }

    // Excellent confidence
    return 'Excellent Reliability: Model confident based on extensive stable data.'
  }

  /**
   * Comprehensive quality assessment
   */
  static assessQuality(
    daysOfData: number,
    reconstructionError: number,
    isValidated: boolean,
    anomalyScore: number = 0
  ): QualityAssessment {
    const dataAgeWeight = this.calculateDataAgeWeight(daysOfData)
    const stabilityFactor = this.calculateStabilityFactor(reconstructionError)
    const anomalyPenalty = this.calculateAnomalyPenalty(
      isValidated,
      reconstructionError,
      anomalyScore
    )
    const validationMultiplier = this.calculateValidationMultiplier(
      isValidated,
      reconstructionError
    )

    const confidenceScore = this.calculateConfidenceScore(
      daysOfData,
      reconstructionError,
      isValidated,
      anomalyScore
    )

    return {
      confidenceScore: Number(confidenceScore.toFixed(1)),
      qualityLabel: this.scoreToQualityLabel(confidenceScore),
      qualityMessage: this.generateQualityMessage(
        confidenceScore,
        daysOfData,
        isValidated,
        reconstructionError
      ),
      factors: {
        dataAgeWeight: Number(dataAgeWeight.toFixed(2)),
        stabilityFactor: Number(stabilityFactor.toFixed(2)),
        anomalyPenalty: Number(anomalyPenalty.toFixed(2)),
        validationMultiplier: Number(validationMultiplier.toFixed(2)),
      },
    }
  }

  /**
   * Check if prediction is reliable enough to act on
   */
  static isReliableForAction(
    confidenceScore: number,
    actionType: 'alert' | 'escalate' | 'predict'
  ): boolean {
    switch (actionType) {
      case 'predict':
        return confidenceScore > 20 // Low threshold for predictions
      case 'alert':
        return confidenceScore > 45 // Medium threshold for alerts
      case 'escalate':
        return confidenceScore > 70 // High threshold for escalation
      default:
        return false
    }
  }

  /**
   * Calculate forecasting confidence on data volume
   */
  static forecastingConfidence(metricsCount: number): number {
    const minHistory = mlConfig.data.minHistoryForForecast || 100

    if (metricsCount < minHistory) return 0
    if (metricsCount < minHistory * 2) return 0.3
    if (metricsCount < minHistory * 5) return 0.7
    return 1.0
  }

  /**
   * Get confidence trend (improving/stable/declining)
   */
  static getConfidenceTrend(
    previousScore: number,
    currentScore: number
  ): 'improving' | 'stable' | 'declining' {
    const change = currentScore - previousScore

    if (change > 5) return 'improving'
    if (change < -5) return 'declining'
    return 'stable'
  }
}

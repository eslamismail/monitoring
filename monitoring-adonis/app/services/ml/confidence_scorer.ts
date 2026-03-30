/**
 * Utility to calculate confidence scores and quality labels for ML predictions.
 * Extracted into a separate class to ensure testability and architectural separation.
 */
export class ConfidenceScorer {
  /**
   * Calculates a confidence score between 5 and 95.
   * 
   * @param basedOnDays Number of days of historical data used for training.
   * @param reconstructionError The MSE from the autoencoder validation.
   * @param isValidated Whether the input passed the autoencoder's anomaly check.
   * @param anomalyScore (Optional) The ONNX anomaly score (0-1).
   */
  public static calculateConfidenceScore(
    basedOnDays: number,
    reconstructionError: number,
    isValidated: boolean,
    anomalyScore: number = 0
  ): number {
    // 1. Base Score from data volume (20% to 95%)
    // If NaN, default to 20
    const safeDays = isNaN(basedOnDays) ? 1 : Math.max(1, basedOnDays)
    let score = Math.min(95, Math.max(20, 20 + ((safeDays - 1) * (95 - 20)) / (30 - 1)))

    // 2. Penalty from Reconstruction Error
    // If NaN, ignore penalty or use a small default
    const safeError = isNaN(reconstructionError) ? 0 : reconstructionError
    
    // Apply Validation Penalties
    if (!isValidated || isNaN(isValidated as any) || safeError > 0.1) {
      // Reduce confidence by 15% to 40% based on reconstruction error severity
      const penalty = Math.min(40, 15 + safeError * 100)
      score = Math.max(5, score - penalty)
    }

    // 3. Penalty from Anomaly Score (High anomaly = lower confidence in trend)
    const safeAnomaly = isNaN(anomalyScore) ? 0 : anomalyScore
    if (safeAnomaly > 0.8) {
      score = Math.max(5, score - 10)
    }

    return Number(score.toFixed(1))
  }

  /**
   * Assesses the quality of the prediction and returns a label and message.
   */
  public static assessQuality(
    basedOnDays: number,
    reconstructionError: number,
    isValidated: boolean,
    anomalyScore: number = 0
  ) {
    const confidenceScore = this.calculateConfidenceScore(
      basedOnDays,
      reconstructionError,
      isValidated,
      anomalyScore
    )

    let qualityLabel = 'Moderate'
    let qualityMessage = 'Prediction is based on sufficient historical patterns.'

    if (confidenceScore > 80) {
      qualityLabel = 'High'
      qualityMessage = 'Strong historical correlation and stable patterns detected.'
    } else if (confidenceScore < 40) {
      qualityLabel = 'Low'
      qualityMessage = 'High pattern shift or insufficient history. Use with caution.'
    }

    return {
      confidenceScore,
      qualityLabel,
      qualityMessage,
    }
  }
}

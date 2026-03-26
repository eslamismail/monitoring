import { test } from '@japa/runner'
import { ConfidenceScorer } from '#services/ml/confidence_scorer'

test.group('ML Confidence Robustness', () => {
  test('calculateConfidenceScore handles NaN values safely', ({ assert }) => {
    // NaN days of data
    const score1 = ConfidenceScorer.calculateConfidenceScore(NaN, 0.1, true, 0)
    assert.isNotNaN(score1)
    assert.isAbove(score1, 0)
    
    // NaN reconstruction error
    const score2 = ConfidenceScorer.calculateConfidenceScore(30, NaN, true, 0)
    assert.isNotNaN(score2)
    assert.isAbove(score2, 0)
    
    // NaN anomaly score
    const score3 = ConfidenceScorer.calculateConfidenceScore(30, 0.1, true, NaN)
    assert.isNotNaN(score3)
    assert.isAbove(score3, 0)
  })

  test('calculateConfidenceScore stays within bounds', ({ assert }) => {
    const scores = [
      ConfidenceScorer.calculateConfidenceScore(0, 0, true, 0),
      ConfidenceScorer.calculateConfidenceScore(100, 100, false, 1.0),
      ConfidenceScorer.calculateConfidenceScore(-1, -1, true, -1),
    ]
    
    for (const score of scores) {
      assert.isAtLeast(score, 5)
      assert.isAtMost(score, 95)
    }
  })

  test('assessQuality returns valid object even with NaN', ({ assert }) => {
    const quality = ConfidenceScorer.assessQuality(NaN, NaN, false, NaN)
    assert.isNotNaN(quality.confidenceScore)
    assert.exists(quality.qualityLabel)
    assert.exists(quality.qualityMessage)
  })
})

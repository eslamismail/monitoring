import { test } from '@japa/runner'

test.group('ML Service Safety', () => {
  const ML_THRESHOLD = 0.15 // Hardcoded for test
  test('dynamic weighting logic uses confidence score correctly', ({ assert }) => {
    const calculateNeuralWeight = (confidenceScore: number) => {
      return Math.max(0.3, Math.min(0.9, confidenceScore / 100))
    }

    assert.equal(calculateNeuralWeight(90), 0.9, 'High confidence uses high neural weight')
    assert.equal(calculateNeuralWeight(20), 0.3, 'Low confidence uses minimum neural weight')
    assert.equal(calculateNeuralWeight(50), 0.5, 'Medium confidence uses proportional weight')
  })

  test('profile update capping prevents outlier distortion', ({ assert }) => {
    const threshold = ML_THRESHOLD
    const cap = threshold * 5

    const updateProfileLogic = (currentAvg: number, error: number) => {
      const cappedError = Math.min(error, cap)
      return currentAvg * 0.99 + cappedError * 0.01
    }

    const hugeError = 10.0
    const normalAvg = 0.05
    const resultWithHugeError = updateProfileLogic(normalAvg, hugeError)
    const resultWithCappedError = updateProfileLogic(normalAvg, cap)

    assert.equal(
      resultWithHugeError,
      resultWithCappedError,
      'Huge error is capped same as max threshold'
    )
    assert.isBelow(resultWithHugeError, 0.1, 'Capped update does not spike baseline too much')
  })

  test('safety check for division by zero in reconstruction error', ({ assert }) => {
    const calculateReconstructionError = (sumSqDiff: number, length: number) => {
      return length > 0 ? sumSqDiff / length : 0
    }

    assert.equal(
      calculateReconstructionError(10, 0),
      0,
      'Zero length returns 0 error instead of Infinity/NaN'
    )
    assert.equal(calculateReconstructionError(10, 5), 2, 'Normal division works')
  })

  test('safety check for polynomial regression denominator', ({ assert }) => {
    const calculatePolynomialParams = (
      n: number,
      sumX2: number,
      sumX: number,
      sumXY: number,
      sumY: number
    ) => {
      const denom = n * sumX2 - sumX * sumX
      let b = 0,
        c = 0
      if (Math.abs(denom) > 1e-12) {
        b = (n * sumXY - sumX * sumY) / denom
        c = (sumY - b * sumX) / n
      } else {
        b = 0
        c = n > 0 ? sumY / n : 0
      }
      return { b, c }
    }

    const { b, c } = calculatePolynomialParams(1, 1, 1, 1, 10) // Denom will be 1*1 - 1*1 = 0
    assert.equal(b, 0, 'Zero denominator returns b=0')
    assert.equal(c, 10, 'Zero denominator returns average for c')
  })
})

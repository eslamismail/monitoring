import { test } from '@japa/runner'

test.group('ML Anomaly Categorization', () => {
  test('categorizes features correctly', ({ assert }) => {
    // Mock categories from MlPredictionService
    const categories: Record<string, number[]> = {
      'CPU Activity': [0, 4, 8, 12, 13, 16],
      'Memory Usage': [1, 5, 9, 14, 15],
      'Disk Usage': [2, 21],
      'Network Traffic': [6, 7, 10, 11],
      'System Load': [3],
      'Time Patterns': [17, 18, 19, 20],
    }

    // Mock high error on network features (indices 6, 7, 10, 11)
    const featureErrors = new Float32Array(24).fill(0.1)
    featureErrors[6] = 2.5
    featureErrors[7] = 2.1
    featureErrors[10] = 1.8
    featureErrors[11] = 2.0

    const categoryErrors: Record<string, number> = {}
    let maxError = 0
    let topCategory = 'Internal Pattern Shift'

    for (const [name, indices] of Object.entries(categories)) {
      const avgError = indices.reduce((sum, idx) => sum + featureErrors[idx], 0) / indices.length
      categoryErrors[name] = avgError
      if (avgError > maxError) {
        maxError = avgError
        topCategory = name
      }
    }

    assert.equal(topCategory, 'Network Traffic')
    assert.isAbove(categoryErrors['Network Traffic'], categoryErrors['CPU Activity'])
  })

  test('categorizes CPU spikes correctly', ({ assert }) => {
    const categories: Record<string, number[]> = {
      'CPU Activity': [0, 4, 8, 12, 13, 16],
      'Memory Usage': [1, 5, 9, 14, 15],
      'Disk Usage': [2, 21],
      'Network Traffic': [6, 7, 10, 11],
      'System Load': [3],
      'Time Patterns': [17, 18, 19, 20],
    }

    const featureErrors = new Float32Array(24).fill(0.1)
    featureErrors[0] = 3.0 // cpu
    featureErrors[4] = 2.5 // maxCP

    let maxError = 0
    let topCategory = ''

    for (const [name, indices] of Object.entries(categories)) {
      const avgError = indices.reduce((sum, idx) => sum + featureErrors[idx], 0) / indices.length
      if (avgError > maxError) {
        maxError = avgError
        topCategory = name
      }
    }

    assert.equal(topCategory, 'CPU Activity')
  })
})

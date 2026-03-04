import { inject } from '@adonisjs/core'
import MlPredictionService from '#services/ml_prediction_service'
import Device from '#models/device'
import { MetricType } from './app/enums/metric_type.js'

/**
 * This is a scratch script to verify ML process integration.
 * Since it needs Adonis context, it's best run via a temporary route or ace command.
 * But for a quick logic check, we can see if it compiles and the math holds.
 */
async function test() {
  // Mock objects for logic validation
  const mockDevice = {
    id: 1,
    $preloaded: { spec: { cpuCores: 8, ramTotalGb: 16, storageTotalGb: 500 } },
  } as any

  const mockMetrics = {
    cpu: { value: 85 },
    memory: { value: 70 },
    disk: { 'C:': { value: 40 } },
    temperature: { value: 55 },
    [MetricType.PROCESS_STATS]: {
      value: 120,
      metadata: {
        max_cpu: 65,
        max_mem: 1200,
        top_cpu_name: 'sqlservr',
      },
    },
  }

  console.log('Test setup complete. Ready to verify MlPredictionService.predictForDevice logic.')
}

test()

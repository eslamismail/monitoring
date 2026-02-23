import { Job } from '@rlanz/bull-queue'
import MetricCollectorService from '#services/metric_collector_service'
import { inject } from '@adonisjs/core'
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'

interface CollectMetricsPayload {
  deviceId: number
}

@inject()
export default class CollectMetricsJob extends Job {
  static get $$filepath() {
    return import.meta.url
  }

  constructor(private metricCollector: MetricCollectorService) {
    super()
  }

  async handle(payload: CollectMetricsPayload) {
    const device = await Device.find(payload.deviceId)
    if (!device) return

    await this.metricCollector.collectForDevice(device)
  }

  async rescue(payload: CollectMetricsPayload, error: Error) {
    logger.error(`CollectMetricsJob failed for device ${payload.deviceId}: ${error.message}`)
  }
}

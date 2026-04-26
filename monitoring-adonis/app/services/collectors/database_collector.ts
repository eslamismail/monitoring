import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class DatabaseCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.DATABASE
  }

  supports(_device: Device): boolean {
    // For now, support all devices, but we could check for tags or properties
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    const results = await this.collectAll(device)
    return results.length > 0 ? results[0] : null
  }

  async collectAll(device: Device): Promise<CollectorResult[]> {
    const metrics = await this.protocol.resolve(device).getDatabaseMetrics(device)

    if (!Array.isArray(metrics)) {
      return []
    }

    return metrics.map((m) => ({
      value: m.value,
      unit: m.unit,
      identifier: m.identifier,
      metadata: m.metadata,
    }))
  }
}

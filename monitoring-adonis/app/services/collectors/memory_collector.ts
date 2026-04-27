import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class MemoryCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.MEMORY
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const result = await this.protocol.resolve(device).getMemoryUsage(device, force)
    return result ? { value: result.value, unit: result.unit, metadata: result.metadata } : null
  }
}

import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class CpuCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.CPU
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const load = await this.protocol.resolve(device).getCpuLoad(device, force)
    return load !== null ? { value: load, unit: '%' } : null
  }
}

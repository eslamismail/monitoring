import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class UptimeCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.UPTIME
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const uptime = await this.protocol.resolve(device).getUptime(device, force)
    return uptime !== null ? { value: uptime, unit: 's' } : null
  }
}

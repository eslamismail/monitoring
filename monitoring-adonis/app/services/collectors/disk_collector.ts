import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

interface DiskResult extends CollectorResult {
  identifier: string
}

@inject()
export default class DiskCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.DISK
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device, _force?: boolean): Promise<null> {
    return null
  }

  async collectAll(device: Device, force?: boolean): Promise<DiskResult[]> {
    const disks = await this.protocol.resolve(device).getDiskUsage(device, force)
    return disks.map((d: any) => ({
      identifier: d.identifier || d.metadata?.path || '',
      value: d.value,
      unit: d.unit || '%',
      metadata: d.metadata,
    }))
  }
}

import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

interface NetworkInterfaceResult {
  name: string
  in_octets: number
  out_octets: number
  status: string
}

@inject()
export default class NetworkCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.NETWORK_IN // Or out, but we'll store both under metadata realistically
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device, _force?: boolean): Promise<null> {
    return null
  }

  async collectAll(device: Device, force?: boolean): Promise<NetworkInterfaceResult[]> {
    const interfaces = await this.protocol.resolve(device).getNetworkInterfaces(device, force)
    return interfaces.map((i: any) => ({
      name: i.name,
      in_octets: i.in_octets,
      out_octets: i.out_octets,
      status: i.status === 'up' || i.status === 1 ? 'up' : 'down',
    }))
  }
}

import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { MetricCollector, DeviceProtocolService } from '#services/collectors/collector_interface'

interface NetworkInterfaceResult {
  name: string
  in_octets: number
  out_octets: number
  status: string
}

@inject()
export default class NetworkCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService,
    private agent: AgentService
  ) {}

  private getService(device: Device): DeviceProtocolService {
    if (device.connectionType === 'winrm') return this.winrm
    if (device.connectionType === 'local_agent') return this.agent
    return this.snmp
  }

  getType(): string {
    return MetricType.NETWORK_IN // Or out, but we'll store both under metadata realistically
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device): Promise<null> {
    return null
  }

  async collectAll(device: Device): Promise<NetworkInterfaceResult[]> {
    const interfaces = await this.getService(device).getNetworkInterfaces(device)
    return interfaces.map((i: any) => ({
      name: i.name,
      in_octets: i.in_octets,
      out_octets: i.out_octets,
      status: i.status === 'up' || i.status === 1 ? 'up' : 'down',
    }))
  }
}

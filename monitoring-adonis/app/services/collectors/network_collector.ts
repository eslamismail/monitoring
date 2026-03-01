import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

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
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.NETWORK_IN
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device): Promise<null> {
    return null
  }

  async collectAll(device: Device): Promise<NetworkInterfaceResult[]> {
    if (device.connectionType === 'winrm') {
      return this.winrm.getNetworkInterfaces(device)
    }

    try {
      const [descriptions, inOctets, outOctets, statuses] = await Promise.all([
        this.snmp.walk(device, STANDARD_OIDS.ifDescr),
        this.snmp.walk(device, STANDARD_OIDS.ifInOctets),
        this.snmp.walk(device, STANDARD_OIDS.ifOutOctets),
        this.snmp.walk(device, STANDARD_OIDS.ifOperStatus),
      ])

      const statusMap: Record<number, string> = {
        1: 'up',
        2: 'down',
        3: 'testing',
      }

      return descriptions.slice(0, 10).map((desc, i) => ({
        name: String(desc),
        in_octets: Number(inOctets[i] ?? 0),
        out_octets: Number(outOctets[i] ?? 0),
        status: statusMap[Number(statuses[i] ?? 2)] ?? 'unknown',
      }))
    } catch (e: any) {
      logger.debug(`Network collect failed for device ${device.id}: ${e.message}`)
      return []
    }
  }
}

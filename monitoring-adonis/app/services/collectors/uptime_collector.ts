import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class UptimeCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.UPTIME
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    if (device.connectionType === 'winrm') {
      const info = await this.winrm.getSystemInfo(device)
      return info.sysUpTime !== undefined ? { value: Number(info.sysUpTime), unit: 's' } : null
    }

    try {
      // sysUpTime is in centiseconds (1/100 of a second)
      const uptime = await this.snmp.get(device, STANDARD_OIDS.sysUpTime)
      if (uptime !== null) {
        const seconds = Math.floor(Number(uptime) / 100)
        return { value: seconds, unit: 's' }
      }
    } catch (e: any) {
      logger.debug(`Uptime collect failed for device ${device.id}: ${e.message}`)
    }
    return null
  }
}

import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class CpuCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.CPU
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    if (device.connectionType === 'winrm') {
      const load = await this.winrm.getCpuLoad(device)
      return load !== null ? { value: load, unit: '%' } : null
    }

    // Try HOST-RESOURCES-MIB hrProcessorLoad first
    try {
      const loads = await this.snmp.walk(device, STANDARD_OIDS.hrProcessorLoad)
      if (loads.length > 0) {
        const validLoads = loads.map((l) => Number(l)).filter((l) => !Number.isNaN(l))
        if (validLoads.length > 0) {
          const avg = validLoads.reduce((a, b) => a + b, 0) / validLoads.length
          return { value: avg, unit: '%' }
        }
      }
    } catch (e: any) {
      logger.debug(`hrProcessorLoad failed for device ${device.id}: ${e.message}`)
    }

    // Fallback to UCD-SNMP laLoadInt
    try {
      const load = await this.snmp.get(device, STANDARD_OIDS.laLoadInt)
      if (load !== null) return { value: Number(load), unit: '%' }
    } catch (e: any) {
      logger.debug(`laLoadInt fallback failed for device ${device.id}: ${e.message}`)
    }

    return null
  }
}

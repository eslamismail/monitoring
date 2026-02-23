import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import Device from '#models/device'
import { STANDARD_OIDS, MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class CpuCollector implements MetricCollector {
  constructor(private snmp: SnmpService) {}

  getType(): string {
    return MetricType.CPU
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    // Try HOST-RESOURCES-MIB hrProcessorLoad first
    try {
      const loads = await this.snmp.walk(device, STANDARD_OIDS.hrProcessorLoad)
      if (loads.length > 0) {
        const avg = loads.reduce((a, b) => a + Number(b), 0) / loads.length
        return { value: avg, unit: '%' }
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

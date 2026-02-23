import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import Device from '#models/device'
import { MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class GpuCollector implements MetricCollector {
  constructor(private snmp: SnmpService) {}

  getType(): string {
    return MetricType.GPU
  }

  supports(device: Device): boolean {
    return !!device.gpuOid
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    if (!device.gpuOid) return null
    try {
      const value = await this.snmp.get(device, device.gpuOid)
      if (value !== null) return { value: Number(value), unit: '%' }
    } catch (e: any) {
      logger.debug(`GPU collect failed for device ${device.id}: ${e.message}`)
    }
    return null
  }
}

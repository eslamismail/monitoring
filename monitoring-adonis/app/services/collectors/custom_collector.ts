import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import Device from '#models/device'
import { MetricType } from '#models/metric'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class CustomCollector implements MetricCollector {
  constructor(
    private snmp: SnmpService,
    private winrm: WinrmService
  ) {}

  getType(): string {
    return MetricType.CUSTOM
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device): Promise<CollectorResult | null> {
    // Standard collect is not used for custom oids as they are multiple
    return null
  }

  async collectAll(device: Device): Promise<CollectorResult[]> {
    const results: CollectorResult[] = []

    // Ensure customOids are loaded
    if (!device.customOids) {
      await device.load('customOids')
    }

    for (const custom of device.customOids) {
      try {
        let value: number | null = null
        if (device.connectionType === 'winrm') {
          value = await this.winrm.executeCustomQuery(device, custom.oid)
        } else {
          const raw = await this.snmp.get(device, custom.oid)
          value = typeof raw === 'number' ? raw : Number(raw)
        }

        if (value !== null && !Number.isNaN(value)) {
          results.push({
            value,
            unit: custom.unit || '',
            identifier: custom.name,
          })
        }
      } catch (e: any) {
        logger.debug(
          `Custom metric collection failed for ${custom.name} on device ${device.id}: ${e.message}`
        )
      }
    }

    return results
  }
}

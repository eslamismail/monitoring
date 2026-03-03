import { inject } from '@adonisjs/core'
import SnmpService from '#services/snmp_service'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import {
  CollectorResult,
  MetricCollector,
  DeviceProtocolService,
} from '#services/collectors/collector_interface'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class CustomCollector implements MetricCollector {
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
    return MetricType.CUSTOM
  }

  supports(device: Device): boolean {
    // Return true if device has any custom queries configured
    return !!device.customOids && device.customOids.length > 0
  }

  async collect(_device: Device): Promise<CollectorResult | null> {
    // Standard collect is not used for custom oids as they are multiple
    return null
  }

  async collectAll(device: Device): Promise<(CollectorResult & { identifier: string })[]> {
    const results: (CollectorResult & { identifier: string })[] = []

    // Ensure customOids are loaded
    if (!device.customOids) {
      await device.load('customOids')
    }

    if (!device.customOids || device.customOids.length === 0) {
      return []
    }

    for (const custom of device.customOids) {
      try {
        const value = await this.getService(device).executeCustomQuery(device, custom.oid)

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

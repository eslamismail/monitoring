import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class CustomCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.CUSTOM
  }

  supports(device: Device): boolean {
    // Return true if device has any custom queries configured
    return !!device.custom_oids && device.custom_oids.length > 0
  }

  async collect(_device: Device, _force?: boolean): Promise<CollectorResult | null> {
    // Standard collect is not used for custom oids as they are multiple
    return null
  }

  async collectAll(
    device: Device,
    _force?: boolean
  ): Promise<(CollectorResult & { identifier: string })[]> {
    const results: (CollectorResult & { identifier: string })[] = []

    // Ensure customOids are loaded
    if (!device.custom_oids) {
      await device.load('custom_oids')
    }

    if (!device.custom_oids || device.custom_oids.length === 0) {
      return []
    }

    const service = this.protocol.resolve(device)

    for (const custom of device.custom_oids) {
      try {
        const value = await service.executeCustomQuery(device, custom.oid)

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

import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
import Device from '#models/device'
import DeviceActiveUser from '#models/device_active_user'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class ActiveUsersCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.ACTIVE_USERS
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    const result = await this.protocol.resolve(device).getActiveUsers(device)

    if (result === null || result === undefined) {
      return null
    }

    const { count, ips } = typeof result === 'number' ? { count: result, ips: [] as string[] } : result

    // Synchronize with database
    try {
      // Mark all as inactive first for this device
      await DeviceActiveUser.query().where('device_id', device.id).update({ is_active: false })

      // Update or create active users
      const now = DateTime.now()
      for (const ip of ips) {
        await DeviceActiveUser.updateOrCreate(
          { device_id: device.id, ip_address: ip },
          {
            last_access: now,
            is_active: true,
          }
        )
      }
    } catch (err: any) {
      logger.error(`Failed to sync active users for device ${device.id}: ${err.message}`)
    }

    return {
      value: count,
      unit: 'users',
    }
  }
}

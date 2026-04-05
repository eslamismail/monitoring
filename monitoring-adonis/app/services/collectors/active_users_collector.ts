import { inject } from '@adonisjs/core'
import Device from '#models/device'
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
    const activeUsers = await this.protocol.resolve(device).getActiveUsers(device)

    if (activeUsers === null || activeUsers === undefined) {
      return null
    }

    return {
      value: activeUsers,
      unit: 'users',
    }
  }
}

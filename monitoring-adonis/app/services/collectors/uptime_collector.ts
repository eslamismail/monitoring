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

@inject()
export default class UptimeCollector implements MetricCollector {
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
    return MetricType.UPTIME
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device): Promise<CollectorResult | null> {
    const uptime = await this.getService(device).getUptime(device)
    return uptime !== null ? { value: uptime, unit: 's' } : null
  }
}

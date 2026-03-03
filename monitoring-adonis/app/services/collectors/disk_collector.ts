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

interface DiskResult extends CollectorResult {
  identifier: string
}

@inject()
export default class DiskCollector implements MetricCollector {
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
    return MetricType.DISK
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(_device: Device): Promise<null> {
    return null
  }

  async collectAll(device: Device): Promise<DiskResult[]> {
    const disks = await this.getService(device).getDiskUsage(device)
    return disks.map((d: any) => ({
      identifier: d.identifier || d.metadata?.path || '',
      value: d.value,
      unit: d.unit || '%',
      metadata: d.metadata,
    }))
  }
}

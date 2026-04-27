import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'

@inject()
export default class ProcessCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.PROCESS_STATS
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const processes = await this.protocol.resolve(device).getProcesses(device, force)

    if (!processes || processes.length === 0) {
      return null
    }

    const count = processes.length

    // Sort processes by CPU and Memory to find top consumers
    const topByCpu = [...processes]
      .sort((a, b) => (b.cpu_percent || 0) - (a.cpu_percent || 0))
      .slice(0, 3)
    const topByMem = [...processes]
      .sort((a, b) => (b.memory_mb || b.memory || 0) - (a.memory_mb || a.memory || 0))
      .slice(0, 3)

    return {
      value: count,
      unit: 'count',
      metadata: {
        total_count: count,
        top_cpu: topByCpu.map((p) => ({ name: p.name, cpu_percent: p.cpu_percent, pid: p.pid })),
        top_mem: topByMem.map((p) => ({
          name: p.name,
          memory_mb: p.memory_mb || p.memory,
          pid: p.pid,
        })),
        max_cpu: topByCpu[0]?.cpu_percent || 0,
        max_mem: topByMem[0]?.memory_mb || topByMem[0]?.memory || 0,
        top_cpu_name: topByCpu[0]?.name || 'unknown',
      },
    }
  }
}

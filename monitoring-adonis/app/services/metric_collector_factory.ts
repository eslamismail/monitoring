import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricCollector } from '#services/collectors/collector_interface'
import CpuCollector from '#services/collectors/cpu_collector'
import MemoryCollector from '#services/collectors/memory_collector'
import DiskCollector from '#services/collectors/disk_collector'
import NetworkCollector from '#services/collectors/network_collector'
import GpuCollector from '#services/collectors/gpu_collector'
import UptimeCollector from '#services/collectors/uptime_collector'

@inject()
export default class MetricCollectorFactory {
  constructor(
    private cpu: CpuCollector,
    private memory: MemoryCollector,
    private disk: DiskCollector,
    private network: NetworkCollector,
    private gpu: GpuCollector,
    private uptime: UptimeCollector
  ) {}

  createForDevice(device: Device): MetricCollector[] {
    const all: MetricCollector[] = [
      this.cpu,
      this.memory,
      this.disk,
      this.network,
      this.gpu,
      this.uptime,
    ]
    return all.filter((c) => c.supports(device))
  }
}

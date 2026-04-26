import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricCollector } from '#services/collectors/collector_interface'
import CpuCollector from '#services/collectors/cpu_collector'
import MemoryCollector from '#services/collectors/memory_collector'
import DiskCollector from '#services/collectors/disk_collector'
import NetworkCollector from '#services/collectors/network_collector'
import UptimeCollector from '#services/collectors/uptime_collector'
import CustomCollector from '#services/collectors/custom_collector'
import ProcessCollector from '#services/collectors/process_collector'
import ActiveUsersCollector from '#services/collectors/active_users_collector'
import DatabaseCollector from '#services/collectors/database_collector'

@inject()
export default class MetricCollectorFactory {
  constructor(
    private cpu: CpuCollector,
    private memory: MemoryCollector,
    private disk: DiskCollector,
    private network: NetworkCollector,
    private uptime: UptimeCollector,
    private custom: CustomCollector,
    private process: ProcessCollector,
    private activeUsers: ActiveUsersCollector,
    private database: DatabaseCollector
  ) {}

  createForDevice(device: Device): MetricCollector[] {
    const all: MetricCollector[] = [
      this.cpu,
      this.memory,
      this.disk,
      this.network,
      this.uptime,
      this.custom,
      this.process,
      this.activeUsers,
      this.database,
    ]
    return all.filter((c) => c.supports(device))
  }
}

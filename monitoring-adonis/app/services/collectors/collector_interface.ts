import Device from '#models/device'
import DeviceDatabase from '#models/device_database'

export interface CollectorResult {
  value: number
  unit: string
  identifier?: string
  metadata?: Record<string, any>
}

export interface DeviceSpecs {
  cpu_cores: number | null
  ram_total_gb: number | null
  storage_total_gb: number | null
  os_name: string | null
  os_version: string | null
  // Lowercase variants for WinRM normalization compatibility
  cpucores?: number | null
  ramtotalgb?: number | null
  storagetotalgb?: number | null
  osname?: string | null
  osversion?: string | null
}

export interface MetricCollector {
  getType(): string
  supports(device: Device): boolean
  collect(device: Device, force?: boolean): Promise<CollectorResult | null>
  collectAll?(device: Device, force?: boolean): Promise<any[]>
}

export interface DeviceProtocolService {
  getCpuLoad(device: Device, force?: boolean): Promise<number | null>
  getMemoryUsage(
    device: Device,
    force?: boolean
  ): Promise<{ value: number; unit: string; metadata: any } | null>
  getDiskUsage(device: Device, force?: boolean): Promise<any[]>
  getNetworkInterfaces(device: Device, force?: boolean): Promise<any[]>
  getProcesses(device: Device, force?: boolean): Promise<any[]>
  getSystemInfo(device: Device, force?: boolean): Promise<Record<string, any>>
  getUptime(device: Device, force?: boolean): Promise<number | null>
  getActiveUsers(device: Device, force?: boolean): Promise<any[] | null>
  executeCustomQuery(device: Device, query: string): Promise<number | null>
  getDeviceSpecs(device: Device, force?: boolean): Promise<DeviceSpecs | null>
  getDatabaseMetricsForConfig(
    device: Device,
    dbConfig: DeviceDatabase,
    force?: boolean
  ): Promise<any[] | null>
  getLogs(device: Device, page?: number, limit?: number, search?: string): Promise<any>
}

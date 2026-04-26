import Device from '#models/device'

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
  collect(device: Device): Promise<CollectorResult | null>
  collectAll?(device: Device): Promise<any[]>
}

export interface DeviceProtocolService {
  getCpuLoad(device: Device): Promise<number | null>
  getMemoryUsage(device: Device): Promise<{ value: number; unit: string; metadata: any } | null>
  getDiskUsage(device: Device): Promise<any[]>
  getNetworkInterfaces(device: Device): Promise<any[]>
  getProcesses(device: Device): Promise<any[]>
  getSystemInfo(device: Device): Promise<Record<string, any>>
  getUptime(device: Device): Promise<number | null>
  getActiveUsers(device: Device): Promise<any[] | null>
  executeCustomQuery(device: Device, query: string): Promise<number | null>
  getDeviceSpecs(device: Device): Promise<DeviceSpecs | null>
  getDatabaseMetrics(device: Device): Promise<any[] | null>
}

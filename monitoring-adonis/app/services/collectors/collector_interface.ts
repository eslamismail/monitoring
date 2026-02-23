import Device from '#models/device'

export interface CollectorResult {
  value: number
  unit: string
  identifier?: string
  metadata?: Record<string, any>
}

export interface MetricCollector {
  getType(): string
  supports(device: Device): boolean
  collect(device: Device): Promise<CollectorResult | null>
}

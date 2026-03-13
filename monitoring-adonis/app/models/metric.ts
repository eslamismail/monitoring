import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'

import { MetricType } from '../enums/metric_type.js'

export const STANDARD_OIDS: Record<string, string> = {
  sysUpTime: '.1.3.6.1.2.1.1.3.0',
  sysDescr: '.1.3.6.1.2.1.1.1.0',
  sysName: '.1.3.6.1.2.1.1.5.0',
  sysLocation: '.1.3.6.1.2.1.1.6.0',
  sysContact: '.1.3.6.1.2.1.1.4.0',
  laLoadInt: '.1.3.6.1.4.1.2021.10.1.5.1',
  memTotalReal: '.1.3.6.1.4.1.2021.4.5.0',
  memAvailReal: '.1.3.6.1.4.1.2021.4.6.0',
  memTotalSwap: '.1.3.6.1.4.1.2021.4.3.0',
  memAvailSwap: '.1.3.6.1.4.1.2021.4.4.0',
  dskPath: '.1.3.6.1.4.1.2021.9.1.2',
  dskDevice: '.1.3.6.1.4.1.2021.9.1.3',
  dskTotal: '.1.3.6.1.4.1.2021.9.1.6',
  dskUsed: '.1.3.6.1.4.1.2021.9.1.8',
  dskPercent: '.1.3.6.1.4.1.2021.9.1.9',
  hrProcessorLoad: '.1.3.6.1.2.1.25.3.3.1.2',
  hrStorageType: '.1.3.6.1.2.1.25.2.3.1.2',
  hrStorageDescr: '.1.3.6.1.2.1.25.2.3.1.3',
  hrStorageAllocationUnits: '.1.3.6.1.2.1.25.2.3.1.4',
  hrStorageSize: '.1.3.6.1.2.1.25.2.3.1.5',
  hrStorageUsed: '.1.3.6.1.2.1.25.2.3.1.6',
  hrMemorySize: '.1.3.6.1.2.1.25.2.2.0',
  ifDescr: '.1.3.6.1.2.1.2.2.1.2',
  ifInOctets: '.1.3.6.1.2.1.2.2.1.10',
  ifOutOctets: '.1.3.6.1.2.1.2.2.1.16',
  ifSpeed: '.1.3.6.1.2.1.2.2.1.5',
  ifOperStatus: '.1.3.6.1.2.1.2.2.1.8',
  ifHCInOctets: '.1.3.6.1.2.1.31.1.1.1.6',
  ifHCOutOctets: '.1.3.6.1.2.1.31.1.1.1.10',

  // Processes (HOST-RESOURCES-MIB)
  hrSWRunIndex: '.1.3.6.1.2.1.25.4.2.1.1',
  hrSWRunName: '.1.3.6.1.2.1.25.4.2.1.2',
  hrSWRunType: '.1.3.6.1.2.1.25.4.2.1.6',
  hrSWRunStatus: '.1.3.6.1.2.1.25.4.2.1.7',
  hrSWRunPerfCPU: '.1.3.6.1.2.1.25.5.1.1.1',
  hrSWRunPerfMem: '.1.3.6.1.2.1.25.5.1.1.2',
}

export default class Metric extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare deviceId: number

  @column()
  declare metricType: MetricType

  @column()
  declare oid: string | null

  @column()
  declare identifier: string | null

  @column()
  declare value: number

  @column()
  declare unit: string | null

  @column({
    prepare: (value: any) => {
      if (!value) return null
      return typeof value === 'object' ? JSON.stringify(value) : value
    },
    consume: (value: any) => {
      if (!value) return null
      if (typeof value === 'object') return value
      if (typeof value === 'string' && value === '[object Object]') return null
      try {
        return JSON.parse(value)
      } catch {
        return value
      }
    },
  })
  declare metadata: Record<string, any> | null

  @column.dateTime()
  declare collectedAt: DateTime

  // @ts-ignore
  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>
}

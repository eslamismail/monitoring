import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany, hasOne } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, HasOne } from '@adonisjs/lucid/types/relations'

import User from '#models/user'
import DeviceGroup from '#models/device_group'
import Metric from '#models/metric'
import Alert from '#models/alert'
import Incident from '#models/incident'
import CustomOid from '#models/custom_oid'
import DeviceSpec from '#models/device_spec'
import IncidentLog from '#models/incident_log'
import PredictionHistory from '#models/prediction_history'

export default class Device extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string

  @column()
  declare connectionType: 'snmp' | 'winrm' | 'local_agent'

  @column()
  declare hostname: string | null

  @column()
  declare ipAddress: string | null

  @column()
  declare snmpVersion: number

  @column({ serializeAs: null })
  declare snmpCommunity: string | null

  @column()
  declare snmpUsername: string | null

  @column()
  declare snmpAuthProtocol: string | null

  @column({ serializeAs: null })
  declare snmpAuthPassword: string | null

  @column()
  declare snmpPrivProtocol: string | null

  @column({ serializeAs: null })
  declare snmpPrivPassword: string | null

  @column()
  declare snmpSecurityLevel: string | null

  @column()
  declare snmpPort: number

  @column()
  declare snmpTimeout: number

  @column()
  declare snmpRetries: number

  @column()
  declare winrmPort: number

  @column()
  declare winrmUseHttps: boolean

  @column()
  declare winrmUsername: string | null

  @column({ serializeAs: null })
  declare winrmPassword: string | null

  @column()
  declare winrmVerifySsl: boolean

  @column()
  declare agentPort: number

  @column({ serializeAs: null })
  declare agentToken: string | null

  @column()
  declare agentUseHttps: boolean

  @column()
  declare pollingInterval: number

  @column()
  declare status: string

  @column({
    prepare: (value: any) => (value ? JSON.stringify(value) : null),
    consume: (value: any) => {
      if (!value || value === '[object Object]') return []
      if (Array.isArray(value)) return value
      try {
        return JSON.parse(value)
      } catch {
        return []
      }
    },
  })
  declare tags: string[] | null

  @column()
  declare notes: string | null

  @column()
  declare sysName: string | null

  @column()
  declare sysDescr: string | null

  @column()
  declare sysLocation: string | null

  @column()
  declare sysContact: string | null

  @column.dateTime()
  declare lastPolledAt: DateTime | null

  @column.dateTime()
  declare lastSuccessfulPollAt: DateTime | null

  @column.dateTime()
  declare lastTrainedAt: DateTime | null

  @column()
  declare predictionStatus: string | null

  @column()
  declare predictionAnomalyScore: number | null

  @column({
    prepare: (value: any) => (value ? JSON.stringify(value) : null),
    consume: (value: any) => {
      if (!value) return null
      try {
        return typeof value === 'string' ? JSON.parse(value) : value
      } catch {
        return null
      }
    },
  })
  declare latestPrediction: any | null

  @column.dateTime()
  declare lastPredictedAt: DateTime | null

  @column.dateTime()
  declare lastHeavyLogAt: DateTime | null

  @column()
  declare consecutiveAnomalies: number

  @column()
  declare userId: number | null

  @column()
  declare deviceGroupId: number | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  // @ts-ignore
  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  // @ts-ignore
  @belongsTo(() => DeviceGroup)
  declare group: BelongsTo<typeof DeviceGroup>

  // @ts-ignore
  @hasMany(() => Metric)
  declare metrics: HasMany<typeof Metric>

  // @ts-ignore
  @hasMany(() => Alert)
  declare alerts: HasMany<typeof Alert>

  // @ts-ignore
  @hasMany(() => Incident)
  declare incidents: HasMany<typeof Incident>

  // @ts-ignore
  @hasMany(() => CustomOid)
  declare customOids: HasMany<typeof CustomOid>

  // @ts-ignore
  @hasOne(() => DeviceSpec)
  declare spec: HasOne<typeof DeviceSpec>

  // @ts-ignore
  @hasMany(() => IncidentLog)
  declare incidentLogs: HasMany<typeof IncidentLog>

  // @ts-ignore
  @hasMany(() => PredictionHistory)
  declare predictionHistories: HasMany<typeof PredictionHistory>
}

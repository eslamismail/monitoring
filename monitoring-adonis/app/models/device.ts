import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany, hasOne } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, HasOne } from '@adonisjs/lucid/types/relations'

import User from '#models/user'
import DeviceGroup from '#models/device_group'
import Metric from '#models/metric'
import Incident from '#models/incident'
import CustomOid from '#models/custom_oid'
import DeviceSpec from '#models/device_spec'
import DeviceDatabase from '#models/device_database'
import IncidentLog from '#models/incident_log'
import PredictionHistory from '#models/prediction_history'
import DeviceActiveUser from '#models/device_active_user'
import { CustomNamingStrategy } from '#start/naming_strategy'
import { DeviceStatus } from '../enums/device_status.js'

export default class Device extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string

  @column()
  declare connection_type: 'snmp' | 'winrm' | 'local_agent'

  @column()
  declare hostname: string | null

  @column()
  declare ip_address: string | null

  @column()
  declare snmp_version: number

  @column({ serializeAs: null })
  declare snmp_community: string | null

  @column()
  declare snmp_username: string | null

  @column()
  declare snmp_auth_protocol: string | null

  @column({ serializeAs: null })
  declare snmp_auth_password: string | null

  @column()
  declare snmp_priv_protocol: string | null

  @column({ serializeAs: null })
  declare snmp_priv_password: string | null

  @column()
  declare snmp_security_level: string | null

  @column()
  declare snmp_port: number

  @column()
  declare snmp_timeout: number

  @column()
  declare snmp_retries: number

  @column()
  declare winrm_port: number

  @column()
  declare winrm_use_https: boolean

  @column()
  declare winrm_username: string | null

  @column({ serializeAs: null })
  declare winrm_password: string | null

  @column()
  declare winrm_verify_ssl: boolean

  @column()
  declare agent_port: number

  @column({ serializeAs: null })
  declare agent_token: string | null

  @column()
  declare agent_use_https: boolean

  @column()
  declare polling_interval: number

  @column()
  declare status: DeviceStatus

  @column()
  declare has_docker: boolean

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
  declare db_monitor: boolean

  @column()
  declare db_type: string

  @column()
  declare db_host: string | null

  @column()
  declare db_port: number

  @column()
  declare db_username: string | null

  @column({ serializeAs: null })
  declare db_password: string | null

  @column()
  declare notes: string | null

  @column()
  declare sys_name: string | null

  @column()
  declare sys_descr: string | null

  @column()
  declare sys_location: string | null

  @column()
  declare sys_contact: string | null

  @column.dateTime()
  declare last_polled_at: DateTime | null

  @column.dateTime()
  declare last_successful_poll_at: DateTime | null

  @column.dateTime()
  declare last_trained_at: DateTime | null

  @column()
  declare prediction_status: string | null

  @column()
  declare prediction_anomaly_score: number | null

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
  declare latest_prediction: any | null

  @column.dateTime()
  declare last_predicted_at: DateTime | null

  @column.dateTime()
  declare last_heavy_log_at: DateTime | null

  @column()
  declare consecutive_anomalies: number

  @column()
  declare user_id: number | null

  @column()
  declare device_group_id: number | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  // @ts-ignore
  @belongsTo(() => User, {
    foreignKey: 'user_id',
  })
  declare user: BelongsTo<typeof User>

  // @ts-ignore
  @belongsTo(() => DeviceGroup, {
    foreignKey: 'device_group_id',
  })
  declare group: BelongsTo<typeof DeviceGroup>

  // @ts-ignore
  @hasMany(() => Metric, {
    foreignKey: 'device_id',
  })
  declare metrics: HasMany<typeof Metric>

  // @ts-ignore
  @hasMany(() => Incident, {
    foreignKey: 'device_id',
  })
  declare incidents: HasMany<typeof Incident>

  // @ts-ignore
  @hasMany(() => CustomOid, {
    foreignKey: 'device_id',
  })
  declare custom_oids: HasMany<typeof CustomOid>

  // @ts-ignore
  @hasOne(() => DeviceSpec, {
    foreignKey: 'device_id',
  })
  declare spec: HasOne<typeof DeviceSpec>

  // @ts-ignore
  @hasMany(() => IncidentLog, {
    foreignKey: 'device_id',
  })
  declare incident_logs: HasMany<typeof IncidentLog>

  // @ts-ignore
  @hasMany(() => PredictionHistory, {
    foreignKey: 'device_id',
  })
  declare prediction_histories: HasMany<typeof PredictionHistory>

  // @ts-ignore
  @hasMany(() => DeviceActiveUser, {
    foreignKey: 'device_id',
  })
  declare active_users: HasMany<typeof DeviceActiveUser>

  // @ts-ignore
  @hasMany(() => DeviceDatabase, {
    foreignKey: 'device_id',
  })
  declare databases: HasMany<typeof DeviceDatabase>
}

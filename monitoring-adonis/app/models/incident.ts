import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Alert from '#models/alert'
import Device from '#models/device'
import User from '#models/user'
import { CustomNamingStrategy } from '#start/naming_strategy'

import { IncidentStatus } from '../enums/incident_status.js'

export default class Incident extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare user_id: number | null

  @column()
  declare alert_id: number

  @column()
  declare device_id: number

  @column()
  declare status: IncidentStatus

  @column()
  declare severity: string

  @column()
  declare message: string

  @column()
  declare triggered_value: number

  @column.dateTime()
  declare triggered_at: DateTime

  @column.dateTime()
  declare acknowledged_at: DateTime | null

  @column.dateTime()
  declare resolved_at: DateTime | null

  @column()
  declare acknowledged_by: number | null

  @column()
  declare notes: string | null

  @column()
  declare source: string | null

  @column()
  declare parent_id: number | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  // @ts-ignore
  @belongsTo(() => Alert, {
    foreignKey: 'alert_id',
  })
  declare alert: BelongsTo<typeof Alert>

  // @ts-ignore
  @belongsTo(() => Device, {
    foreignKey: 'device_id',
  })
  declare device: BelongsTo<typeof Device>

  // @ts-ignore
  @belongsTo(() => User, {
    foreignKey: 'user_id',
  })
  declare user: BelongsTo<typeof User>

  // @ts-ignore
  @belongsTo(() => User, {
    foreignKey: 'acknowledged_by',
  })
  declare acknowledged_by_user: BelongsTo<typeof User>

  // @ts-ignore
  @hasMany(() => Incident, {
    foreignKey: 'parent_id',
  })
  declare children: HasMany<typeof Incident>
}

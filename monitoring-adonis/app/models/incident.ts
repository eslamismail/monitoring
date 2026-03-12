import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Alert from '#models/alert'
import Device from '#models/device'
import User from '#models/user'

import { IncidentStatus } from '../enums/incident_status.js'

export default class Incident extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number | null

  @column()
  declare alertId: number

  @column()
  declare deviceId: number

  @column()
  declare status: IncidentStatus

  @column()
  declare severity: string

  @column()
  declare message: string

  @column()
  declare triggeredValue: number

  @column.dateTime()
  declare triggeredAt: DateTime

  @column.dateTime()
  declare acknowledgedAt: DateTime | null

  @column.dateTime()
  declare resolvedAt: DateTime | null

  @column()
  declare acknowledgedBy: number | null

  @column()
  declare notes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  // @ts-ignore
  @belongsTo(() => Alert)
  declare alert: BelongsTo<typeof Alert>

  // @ts-ignore
  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>

  // @ts-ignore
  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  // @ts-ignore
  @belongsTo(() => User, {
    foreignKey: 'acknowledgedBy',
  })
  declare acknowledgedByUser: BelongsTo<typeof User>
}

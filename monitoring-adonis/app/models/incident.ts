import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Alert from '#models/alert'
import Device from '#models/device'
import User from '#models/user'

export enum IncidentStatus {
  OPEN = 'open',
  ACKNOWLEDGED = 'acknowledged',
  RESOLVED = 'resolved',
}

export default class Incident extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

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

  @belongsTo(() => Alert)
  declare alert: BelongsTo<typeof Alert>

  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>

  @belongsTo(() => User, { foreignKey: 'acknowledgedBy' })
  declare acknowledgedByUser: BelongsTo<typeof User>
}

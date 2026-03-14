import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import { CustomNamingStrategy } from '#start/naming_strategy'
import Device from '#models/device'
import Incident from '#models/incident'
import User from '#models/user'

import { AlertOperator, AlertSeverity } from '../enums/alert_enums.js'

export default class Alert extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare user_id: number | null

  @column()
  declare device_id: number | null

  @column()
  declare name: string

  @column()
  declare metric_type: string

  @column()
  declare identifier: string | null

  @column()
  declare operator: AlertOperator

  @column()
  declare threshold: number

  @column()
  declare severity: AlertSeverity

  @column()
  declare duration: number

  @column()
  declare is_active: boolean

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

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
  @hasMany(() => Incident, {
    foreignKey: 'alert_id',
  })
  declare incidents: HasMany<typeof Incident>

  /** Evaluate whether a value triggers this alert */
  public evaluate(value: number): boolean {
    let thresholdVal = Number(this.threshold)
    // Uptime thresholds are configured in minutes, but the checked value is in seconds
    if (this.metric_type === 'uptime') {
      thresholdVal = thresholdVal * 60
    }

    switch (this.operator) {
      case AlertOperator.GT:
        return value > thresholdVal
      case AlertOperator.GTE:
        return value >= thresholdVal
      case AlertOperator.LT:
        return value < thresholdVal
      case AlertOperator.LTE:
        return value <= thresholdVal
      case AlertOperator.EQ:
        return value === thresholdVal
      default:
        return false
    }
  }
}

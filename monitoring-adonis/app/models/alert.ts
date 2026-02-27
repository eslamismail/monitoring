import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import Incident from '#models/incident'

export enum AlertOperator {
  GT = 'gt',
  LT = 'lt',
  GTE = 'gte',
  LTE = 'lte',
  EQ = 'eq',
}

export enum AlertSeverity {
  INFO = 'info',
  WARNING = 'warning',
  CRITICAL = 'critical',
}

export default class Alert extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare deviceId: number | null

  @column()
  declare name: string

  @column()
  declare metricType: string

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
  declare isActive: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>

  @hasMany(() => Incident)
  declare incidents: HasMany<typeof Incident>

  /** Evaluate whether a value triggers this alert */
  public evaluate(value: number): boolean {
    let thresholdVal = Number(this.threshold)
    // Uptime thresholds are configured in minutes, but the checked value is in seconds
    if (this.metricType === 'uptime') {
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

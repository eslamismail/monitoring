import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class PredictionHistory extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare device_id: number

  @column()
  declare predicted_hours: number | null

  @column()
  declare predicted_days: number | null

  @column.dateTime()
  declare predicted_date: DateTime | null

  @column()
  declare predicted_users: number | null

  @column()
  declare status: string | null

  @column()
  declare quality_label: string | null

  @column()
  declare anomaly_score: number | null

  @column()
  declare confidence_score: number | null

  @column()
  declare accuracy: number | null

  @column()
  declare reconstruction_error: number | null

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
  declare feature_importance: any | null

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
  declare solutions: any | null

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
  declare reasons: string[] | null

  @column()
  declare forecast_anomaly_minutes: number | null

  @column()
  declare is_recurring: boolean

  @column()
  declare confidence_label: string | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime

  @belongsTo(() => Device, {
    foreignKey: 'device_id',
  })
  declare device: BelongsTo<typeof Device>
}

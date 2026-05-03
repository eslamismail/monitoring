import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class DeviceDatabase extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare device_id: number

  @column()
  declare label: string

  @column()
  declare db_type: string

  @column()
  declare db_host: string

  @column()
  declare db_port: number

  @column()
  declare db_username: string | null

  @column({ serializeAs: null })
  declare db_password: string | null

  @column()
  declare is_active: boolean

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  @belongsTo(() => Device, {
    foreignKey: 'device_id',
  })
  declare device: BelongsTo<typeof Device>
}

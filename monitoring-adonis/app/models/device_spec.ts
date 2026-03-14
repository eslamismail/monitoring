import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class DeviceSpec extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare device_id: number

  @column()
  declare cpu_cores: number | null

  @column()
  declare ram_total_gb: number | null

  @column()
  declare storage_total_gb: number | null

  @column()
  declare os_name: string | null

  @column()
  declare os_version: string | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  @belongsTo(() => Device, {
    foreignKey: 'device_id',
  })
  declare device: BelongsTo<typeof Device>
}

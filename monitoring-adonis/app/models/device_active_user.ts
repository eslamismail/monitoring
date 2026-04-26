import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class DeviceActiveUser extends BaseModel {
  public static table = 'device_active_users'
  static namingStrategy = new CustomNamingStrategy()

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare device_id: number

  @column()
  declare ip_address: string

  @column()
  declare local_port: number | null

  @column()
  declare remote_port: number | null

  @column()
  declare protocol: string | null

  @column()
  declare state: string | null

  @column()
  declare process_name: string | null

  @column()
  declare city: string | null

  @column()
  declare region: string | null

  @column()
  declare country: string | null

  @column()
  declare country_code: string | null

  @column()
  declare isp: string | null

  @column()
  declare reverse_dns: string | null

  @column()
  declare latitude: number | null

  @column()
  declare longitude: number | null

  @column.dateTime()
  declare last_access: DateTime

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

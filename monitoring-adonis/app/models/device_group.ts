import { DateTime } from 'luxon'
import { BaseModel, column, hasMany, belongsTo } from '@adonisjs/lucid/orm'
import type { HasMany, BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import User from '#models/user'

import { CustomNamingStrategy } from '#start/naming_strategy'

export default class DeviceGroup extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare user_id: number | null

  @column()
  declare name: string

  @column()
  declare color: string | null

  @column()
  declare description: string | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  // @ts-ignore
  @hasMany(() => Device, {
    foreignKey: 'device_group_id',
  })
  declare devices: HasMany<typeof Device>

  // @ts-ignore
  @belongsTo(() => User, {
    foreignKey: 'user_id',
  })
  declare user: BelongsTo<typeof User>
}

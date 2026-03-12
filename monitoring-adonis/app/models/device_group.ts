import { DateTime } from 'luxon'
import { BaseModel, column, hasMany, belongsTo } from '@adonisjs/lucid/orm'
import type { HasMany, BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import User from '#models/user'

export default class DeviceGroup extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number | null

  @column()
  declare name: string

  @column()
  declare color: string | null

  @column()
  declare description: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  // @ts-ignore
  @hasMany(() => Device)
  declare devices: HasMany<typeof Device>

  // @ts-ignore
  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>
}

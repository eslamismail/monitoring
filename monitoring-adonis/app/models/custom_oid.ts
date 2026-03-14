import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class CustomOid extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare device_id: number

  @column()
  declare name: string

  @column()
  declare oid: string

  @column()
  declare unit: string | null

  // @ts-ignore
  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>
}

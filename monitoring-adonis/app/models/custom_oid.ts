import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'

export default class CustomOid extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare deviceId: number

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

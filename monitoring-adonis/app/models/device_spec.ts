import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Device from '#models/device'

export default class DeviceSpec extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare deviceId: number

  @column()
  declare cpuCores: number | null

  @column()
  declare ramTotalGb: number | null

  @column()
  declare storageTotalGb: number | null

  @column()
  declare osName: string | null

  @column()
  declare osVersion: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  @belongsTo(() => Device)
  declare device: BelongsTo<typeof Device>
}

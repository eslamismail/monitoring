import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { Role as BaseRole } from '@holoyan/adonisjs-permissions'

export default class Role extends BaseRole {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare slug: string

  @column()
  declare title: string | null

  @column()
  declare scope: string

  @column()
  declare entityType: string

  @column()
  declare entityId: string

  @column()
  declare allowed: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}

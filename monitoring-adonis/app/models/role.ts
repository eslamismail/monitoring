import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { ModelRole } from '@holoyan/adonisjs-permissions'

export default class Role extends ModelRole {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare slug: string

  @column()
  declare title: string | null

  @column()
  declare scope: string

  @column()
  declare entityType: string | null

  @column()
  declare entityId: string | null

  @column()
  declare allowed: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
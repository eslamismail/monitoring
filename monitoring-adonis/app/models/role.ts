import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { ModelRole } from '@holoyan/adonisjs-permissions'

export default class Role extends ModelRole {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string

  @column()
  declare guard_name: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
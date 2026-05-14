import { DateTime } from 'luxon'
import { BaseModel, beforeSave, column, hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import Subscription from '#models/subscription'
import { CustomNamingStrategy } from '#start/naming_strategy'
import string from '@adonisjs/core/helpers/string'

export default class SubscriptionPlan extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()

  @beforeSave()
  public static async generateSlug(plan: SubscriptionPlan) {
    if (plan.$dirty.name && !plan.slug) {
      plan.slug = string.dashCase(plan.name)
    }
  }

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string

  @column()
  declare slug: string

  @column()
  declare max_devices: number

  @column()
  declare retention_days: number

  @column()
  declare price: number

  @column()
  declare billing_cycle: string

  @column({
    prepare: (value: any) => (value ? JSON.stringify(value) : null),
    consume: (value: any) => {
      if (!value) return null
      try {
        return typeof value === 'string' ? JSON.parse(value) : value
      } catch {
        return null
      }
    },
  })
  declare features: any

  @column()
  declare is_active: boolean

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  @hasMany(() => Subscription, {
    foreignKey: 'plan_id',
  })
  declare subscriptions: HasMany<typeof Subscription>
}

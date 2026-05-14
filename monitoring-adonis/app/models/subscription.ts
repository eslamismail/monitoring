import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import User from '#models/user'
import SubscriptionPlan from '#models/subscription_plan'
import { CustomNamingStrategy } from '#start/naming_strategy'

export default class Subscription extends BaseModel {
  static namingStrategy = new CustomNamingStrategy()

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare user_id: number

  @column()
  declare plan_id: number

  @column()
  declare status: string

  @column.dateTime()
  declare start_date: DateTime

  @column.dateTime()
  declare end_date: DateTime | null

  @column.dateTime()
  declare trial_ends_at: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  @belongsTo(() => User, {
    foreignKey: 'user_id',
  })
  declare user: BelongsTo<typeof User>

  @belongsTo(() => SubscriptionPlan, {
    foreignKey: 'plan_id',
  })
  declare plan: BelongsTo<typeof SubscriptionPlan>
}

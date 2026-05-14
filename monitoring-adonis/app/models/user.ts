import { DateTime } from 'luxon'
import hash from '@adonisjs/core/services/hash'
import { compose } from '@adonisjs/core/helpers'
import { BaseModel, beforeSave, column, hasMany, manyToMany, hasOne } from '@adonisjs/lucid/orm'
import type { HasMany, ManyToMany, HasOne } from '@adonisjs/lucid/types/relations'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import { DbAccessTokensProvider } from '@adonisjs/auth/access_tokens'

const AuthFinder = withAuthFinder(() => hash.use('scrypt'), {
  uids: ['email'],
  passwordColumnName: 'password',
})

import { CustomNamingStrategy } from '#start/naming_strategy'
import { hasPermissions } from '@holoyan/adonisjs-permissions'
import Alert from '#models/alert'
import Role from '#models/role'
import Subscription from '#models/subscription'

export default class User extends compose(BaseModel, AuthFinder, hasPermissions()) {
  static namingStrategy = new CustomNamingStrategy()
  @column({ isPrimary: true })
  declare id: number

  public getModelId() {
    return this.id
  }

  @beforeSave()
  public static async hashPassword(user: any) {
    if (user.$dirty.password && user.password) {
      // Only hash if it's not already a hash string
      const isAlreadyHashed =
        user.password.startsWith('$scrypt$') ||
        user.password.startsWith('$argon2$') ||
        user.password.startsWith('$bcrypt$')

      if (!isAlreadyHashed) {
        user.password = await hash.make(user.password)
      }
    }
  }

  @column()
  declare name: string | null

  @column()
  declare email: string

  @column({ serializeAs: null })
  declare password: string

  @column()
  declare googleId: string | null

  @column()
  declare avatarUrl: string | null

  @column({
    prepare: (value: any) => (value ? JSON.stringify(value) : null),
    consume: (value: any) => {
      if (!value) return null
      try {
        return typeof value === 'string' ? JSON.parse(value) : value
      } catch {
        return value
      }
    },
  })
  declare ui_settings: Record<string, any> | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime | null

  static accessTokens = DbAccessTokensProvider.forModel(User, {
    expiresIn: '24 hours',
  })

  @hasMany(() => Alert, {
    foreignKey: 'user_id',
  })
  declare alerts: HasMany<typeof Alert>

  @manyToMany(() => Role, {
    pivotTable: 'model_roles',
    pivotForeignKey: 'model_id',
    pivotRelatedForeignKey: 'role_id',
    serializeAs: 'roles',
  })
  declare userRoles: ManyToMany<typeof Role>

  @hasOne(() => Subscription, {
    foreignKey: 'user_id',
  })
  declare subscription: HasOne<typeof Subscription>

  public async getActivePlan() {
    await this.load('subscription', (query) => {
      query.preload('plan').where('status', 'active')
    })
    return this.subscription?.plan || null
  }

  public async hasFeature(featureName: string) {
    if (
      (await this.hasRole('admin')) ||
      (await this.hasRole('super_admin')) ||
      (await this.hasRole('superadmin'))
    ) {
      return true
    }

    const plan = await this.getActivePlan()
    if (!plan) return false

    const features = Array.isArray(plan.features)
      ? plan.features
      : typeof plan.features === 'string'
        ? JSON.parse(plan.features)
        : []

    return features.some((f: string) => f.toLowerCase().includes(featureName.toLowerCase()))
  }
}

import User from '#models/user'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import SubscriptionPlan from '#models/subscription_plan'
import Subscription from '#models/subscription'

export default class AuthService {
  async register(data: any) {
    const user = await User.create(data)
    await user.syncRoles(['user'])

    // Assign Silver plan by default
    const silverPlan = await SubscriptionPlan.findBy('slug', 'silver')
    if (silverPlan) {
      await Subscription.create({
        user_id: user.id,
        plan_id: silverPlan.id,
        status: 'active',
        start_date: DateTime.now(),
      })
    }

    return user
  }

  async login(email: string, password: string) {
    const user = await User.verifyCredentials(email, password)
    return user
  }

  async findOrCreateSocialUser(googleUser: any) {
    const user = await User.firstOrNew({ email: googleUser.email })
    const isNew = !user.$isPersisted

    user.merge({
      googleId: googleUser.id,
      avatarUrl: googleUser.avatarUrl,
      name: googleUser.name,
    })

    if (isNew) {
      user.password = Math.random().toString(36).slice(-10) + Math.random().toString(36).slice(-10)
    }

    await user.save()

    if (isNew) {
      await user.syncRoles(['user'])

      // Assign Silver plan by default
      const silverPlan = await SubscriptionPlan.findBy('slug', 'silver')
      if (silverPlan) {
        await Subscription.create({
          user_id: user.id,
          plan_id: silverPlan.id,
          status: 'active',
          start_date: DateTime.now(),
        })
      }
    }

    return user
  }

  async createSession(user: User) {
    await user.load('userRoles')
    const token = await User.accessTokens.create(user)
    return { token: token.value!.release(), user }
  }

  async updateProfile(user: User, data: any) {
    if (data.password) {
      user.password = data.password
    }
    if (data.name) user.name = data.name
    if (data.email) user.email = data.email
    if (data.ui_settings) user.ui_settings = { ...(user.ui_settings || {}), ...data.ui_settings }

    await user.save()
    return user
  }

  /**
   * Extends the expiration of an access token.
   * Defaults to 1 hour from now.
   */
  async renewToken(identifier: any, durationMinutes: number = 60) {
    try {
      await db
        .from('auth_access_tokens')
        .where('id', identifier as any)
        .update({
          expires_at: DateTime.now().plus({ minutes: durationMinutes }).toSQL(),
        })
    } catch (error) {
      // Silently fail if token renewal fails, as it shouldn't block the main request
    }
  }
}

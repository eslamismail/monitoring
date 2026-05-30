import { inject } from '@adonisjs/core'
import User from '#models/user'
import Subscription from '#models/subscription'
import { DateTime } from 'luxon'
import { Exception } from '@adonisjs/core/exceptions'

@inject()
export default class UsersService {
  async index() {
    return User.query()
      .preload('userRoles')
      .preload('subscription', (q) => q.preload('plan'))
      .orderBy('name', 'asc')
  }

  async show(id: number) {
    return User.query()
      .where('id', id)
      .preload('userRoles')
      .preload('subscription', (q) => q.preload('plan'))
      .firstOrFail()
  }

  async create(data: { name: string; email: string; password: string; role?: string }) {
    const user = await User.create({
      name: data.name,
      email: data.email,
      password: data.password,
    })
    if (data.role) {
      await user.syncRoles([data.role])
    }
    await user.load('userRoles')
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }

  async update(
    id: number,
    data: { name?: string; email?: string; password?: string; role?: string }
  ) {
    const user = await this.show(id)
    if (data.name) user.name = data.name
    if (data.email) user.email = data.email
    if (data.password) user.password = data.password
    await user.save()
    if (data.role !== undefined) {
      await user.syncRoles([data.role])
    }
    await user.load('userRoles')
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }

  async updateSubscription(id: number, data: { plan_id: number; duration: 'monthly' | 'yearly' }) {
    const user = await this.show(id)
    
    const isAdmin = user.userRoles?.some((r) =>
      ['admin', 'super_admin', 'superadmin'].includes(r.slug)
    )
    if (isAdmin) {
      throw new Exception('Administrators cannot have subscriptions', { status: 403 })
    }

    let subscription = await Subscription.query().where('user_id', user.id).first()

    if (!subscription) {
      subscription = new Subscription()
      subscription.user_id = user.id
    }

    subscription.plan_id = data.plan_id
    subscription.status = 'active'
    subscription.start_date = DateTime.now()

    if (data.duration === 'yearly') {
      subscription.end_date = DateTime.now().plus({ years: 1 })
    } else {
      subscription.end_date = DateTime.now().plus({ months: 1 })
    }

    await subscription.save()
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }

  async cancelSubscription(id: number) {
    const user = await this.show(id)
    const subscription = await Subscription.query().where('user_id', user.id).first()
    if (subscription) {
      await subscription.delete()
    }
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }
}

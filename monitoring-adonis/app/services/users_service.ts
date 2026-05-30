import { inject } from '@adonisjs/core'
import User from '#models/user'
import Subscription from '#models/subscription'
import { DateTime } from 'luxon'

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

  async create(data: { name: string; email: string; password: string; role?: string; plan_id?: number }) {
    const user = await User.create({
      name: data.name,
      email: data.email,
      password: data.password,
    })
    if (data.role) {
      await user.syncRoles([data.role])
    }
    if (data.plan_id !== undefined && data.plan_id !== null) {
      const subscription = new Subscription()
      subscription.user_id = user.id
      subscription.plan_id = data.plan_id
      subscription.status = 'active'
      subscription.start_date = DateTime.now()
      await subscription.save()
    }
    await user.load('userRoles')
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }

  async update(
    id: number,
    data: { name?: string; email?: string; password?: string; role?: string; plan_id?: number | null }
  ) {
    const user = await this.show(id)
    if (data.name) user.name = data.name
    if (data.email) user.email = data.email
    if (data.password) user.password = data.password
    await user.save()
    if (data.role !== undefined) {
      await user.syncRoles([data.role])
    }
    if (data.plan_id !== undefined) {
      let subscription = await Subscription.query().where('user_id', user.id).first()
      if (data.plan_id === null) {
        if (subscription) await subscription.delete()
      } else {
        if (!subscription) {
          subscription = new Subscription()
          subscription.user_id = user.id
        }
        subscription.plan_id = data.plan_id
        subscription.status = 'active'
        if (!subscription.start_date) subscription.start_date = DateTime.now()
        await subscription.save()
      }
    }
    await user.load('userRoles')
    await user.load('subscription', (q) => q.preload('plan'))
    return user
  }

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }
}

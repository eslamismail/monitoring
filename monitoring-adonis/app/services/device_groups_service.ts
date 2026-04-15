import { inject } from '@adonisjs/core'
import DeviceGroup from '#models/device_group'
import User from '#models/user'

@inject()
export default class DeviceGroupsService {
  async index(user: User) {
    const qb = DeviceGroup.query()
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    return qb.orderBy('name', 'asc')
  }

  async show(id: number, user: User) {
    const qb = DeviceGroup.query().where('id', id)
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    return qb.preload('devices').firstOrFail()
  }

  async create(user: User, data: any) {
    return DeviceGroup.create({
      ...data,
      user_id: user.id,
    })
  }

  async update(id: number, user: User, data: any) {
    const group = await this.show(id, user)
    group.merge(data)
    await group.save()
    return group
  }

  async destroy(id: number, user: User) {
    const group = await this.show(id, user)
    await group.delete()
  }
}

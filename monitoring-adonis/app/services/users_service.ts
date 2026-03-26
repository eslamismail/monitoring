import { inject } from '@adonisjs/core'
import User from '#models/user'

@inject()
export default class UsersService {
  async index() {
    return User.query().preload('userRoles').orderBy('name', 'asc')
  }

  async show(id: number) {
    return User.query().where('id', id).preload('userRoles').firstOrFail()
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
    return user
  }

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }
}

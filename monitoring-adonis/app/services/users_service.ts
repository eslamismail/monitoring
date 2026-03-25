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

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }
}

import { inject } from '@adonisjs/core'
import User from '#models/user'

@inject()
export default class UsersService {
  async index() {
    return User.query().orderBy('name', 'asc')
  }

  async show(id: number) {
    return User.findOrFail(id)
  }

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }
}

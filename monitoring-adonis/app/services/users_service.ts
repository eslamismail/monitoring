import { inject } from '@adonisjs/core'
import User from '#models/user'

@inject()
export default class UsersService {
  async findAll() {
    return User.query().orderBy('name', 'asc')
  }

  async findOne(id: number) {
    return User.findOrFail(id)
  }

  async remove(id: number) {
    const user = await this.findOne(id)
    await user.delete()
  }
}

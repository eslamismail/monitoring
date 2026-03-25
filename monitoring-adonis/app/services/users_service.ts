import { inject } from '@adonisjs/core'
import User from '#models/user'

@inject()
export default class UsersService {
  async index() {
    // @ts-ignore
    return User.query().preload('roles').orderBy('name', 'asc')
  }

  async show(id: number) {
    // @ts-ignore
    return User.query().where('id', id).preload('roles').firstOrFail()
  }

  async destroy(id: number) {
    const user = await this.show(id)
    await user.delete()
  }
}

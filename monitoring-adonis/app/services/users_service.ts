import { inject } from '@adonisjs/core'

@inject()
export default class UsersService {
  async findAll() {
    const { default: UserModel } = await import('#models/user')
    return UserModel.query().orderBy('name', 'asc')
  }

  async findOne(id: number) {
    const { default: UserModel } = await import('#models/user')
    return UserModel.findOrFail(id)
  }

  async remove(id: number) {
    const user = await this.findOne(id)
    await user.delete()
  }
}

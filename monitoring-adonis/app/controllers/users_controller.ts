import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import UsersService from '#services/users_service'

@inject()
export default class UsersController {
  constructor(private usersService: UsersService) {}

  async index() {
    return this.usersService.findAll()
  }

  async show({ params }: HttpContext) {
    return this.usersService.findOne(params.id)
  }

  async destroy({ params }: HttpContext) {
    await this.usersService.remove(params.id)
    return { success: true }
  }
}

import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import UsersService from '#services/users_service'

import BaseController from '#controllers/base_controller'

@inject()
export default class UsersController extends BaseController {
  constructor(private usersService: UsersService) {
    super()
  }

  async index(ctx: HttpContext) {
    const data = await this.usersService.index()
    return this.success(ctx, data)
  }

  async show(ctx: HttpContext) {
    const user = await this.usersService.show(ctx.params.id)
    return this.success(ctx, user)
  }

  async destroy(ctx: HttpContext) {
    await this.usersService.destroy(ctx.params.id)
    return this.success(ctx, null, 'User deleted successfully')
  }
}

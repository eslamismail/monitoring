import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import UsersService from '#services/users_service'
import User from '#models/user'

import BaseController from '#controllers/base_controller'

@inject()
export default class UsersController extends BaseController {
  constructor(private usersService: UsersService) {
    super()
  }

  async index(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    if (!(await user.hasRole('admin'))) {
      return this.error(ctx, 'Unauthorized', 403)
    }
    const data = await this.usersService.index()
    return this.success(ctx, data)
  }

  async show(ctx: HttpContext) {
    const authUser = ctx.auth.getUserOrFail() as User
    if (!(await authUser.hasRole('admin'))) {
      return this.error(ctx, 'Unauthorized', 403)
    }
    const user = await this.usersService.show(ctx.params.id)
    return this.success(ctx, user)
  }

  async destroy(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    if (!(await user.hasRole('admin'))) {
      return this.error(ctx, 'Unauthorized', 403)
    }
    await this.usersService.destroy(ctx.params.id)
    return this.success(ctx, null, 'User deleted successfully')
  }
}

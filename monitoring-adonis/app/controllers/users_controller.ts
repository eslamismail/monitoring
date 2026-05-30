import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import UsersService from '#services/users_service'
import {
  createUserValidator,
  updateUserValidator,
  updateUserSubscriptionValidator,
} from '#validators/user'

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

  async store(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(createUserValidator)
    const user = await this.usersService.create(data)
    return this.success(ctx, user, 'User created successfully', 201)
  }

  async update(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(updateUserValidator, {
      meta: { userId: ctx.params.id },
    })
    const user = await this.usersService.update(ctx.params.id, data)
    return this.success(ctx, user, 'User updated successfully')
  }

  async destroy(ctx: HttpContext) {
    await this.usersService.destroy(ctx.params.id)
    return this.success(ctx, null, 'User deleted successfully')
  }

  async updateSubscription(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(updateUserSubscriptionValidator)
    const user = await this.usersService.updateSubscription(ctx.params.id, data)
    return this.success(ctx, user, 'User subscription updated successfully')
  }

  async cancelSubscription(ctx: HttpContext) {
    const user = await this.usersService.cancelSubscription(ctx.params.id)
    return this.success(ctx, user, 'User subscription cancelled successfully')
  }
}

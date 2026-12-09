import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AuthService from '#services/auth_service'
import User from '#models/user'
import { registerValidator, loginValidator, updateProfileValidator } from '#validators/auth'

import BaseController from '#controllers/base_controller'

@inject()
export default class AuthController extends BaseController {
  constructor(private authService: AuthService) {
    super()
  }

  async register(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(registerValidator)
    const user = (await this.authService.register(data)) as User
    const session = await this.authService.createSession(user)
    return this.success(ctx, session, 'Registration successful', 201)
  }

  async login(ctx: HttpContext) {
    const { email, password } = await ctx.request.validateUsing(loginValidator)
    const user = (await this.authService.login(email, password)) as User
    const session = await this.authService.createSession(user)
    return this.success(ctx, session, 'Login successful')
  }

  async me(ctx: HttpContext) {
    const user = await ctx.auth.getUserOrFail()
    await user.load('userRoles')
    await user.load('subscription', (q) => {
      q.preload('plan')
    })
    return this.success(ctx, user)
  }

  async updateProfile(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as unknown as User
    const data = await ctx.request.validateUsing(updateProfileValidator, {
      meta: { userId: user.id },
    })
    const updatedUser = await this.authService.updateProfile(user, data)
    return this.success(ctx, updatedUser, 'Profile updated successfully')
  }

  async logout(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as unknown as User
    const token = ctx.auth.user!.currentAccessToken
    if (token) {
      await User.accessTokens.delete(user, token.identifier)
      // Kick any live socket opened with this token so it stops receiving events
      const { default: ws } = await import('#services/ws_service')
      await ws.disconnectUser(user.id, token.identifier as any).catch(() => {})
    }
    return this.success(ctx, null, 'Logged out successfully')
  }
}

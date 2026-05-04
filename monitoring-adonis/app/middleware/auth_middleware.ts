import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Authenticators } from '@adonisjs/auth/types'
import { inject } from '@adonisjs/core'
import AuthService from '#services/auth_service'

/**
 * Auth middleware is used authenticate HTTP requests and deny
 * access to unauthenticated users.
 */
@inject()
export default class AuthMiddleware {
  constructor(protected authService: AuthService) {}

  /**
   * The URL to redirect to, when authentication fails
   */
  redirectTo = '/login'

  async handle(
    ctx: HttpContext,
    next: NextFn,
    options: {
      guards?: (keyof Authenticators)[]
    } = {}
  ) {
    try {
      await ctx.auth.authenticateUsing(options.guards)

      // Renew token on activity (rolling expiration)
      const token = ctx.auth.user?.currentAccessToken
      if (token) {
        await this.authService.renewToken(token.identifier)
      }
    } catch (error) {
      if (ctx.request.accepts(['json', 'html']) === 'json') {
        return ctx.response.unauthorized({ message: 'Unauthorized access' })
      }
      return ctx.response.redirect(this.redirectTo)
    }
    return next()
  }
}

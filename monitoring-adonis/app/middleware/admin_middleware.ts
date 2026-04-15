import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import User from '#models/user'

export default class AdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const user = ctx.auth.getUserOrFail() as User
    if (
      !(
        (await user.hasRole('admin')) ||
        (await user.hasRole('super_admin')) ||
        (await user.hasRole('superadmin'))
      )
    ) {
      return ctx.response.forbidden({ message: 'Forbidden: admin access required' })
    }
    return next()
  }
}

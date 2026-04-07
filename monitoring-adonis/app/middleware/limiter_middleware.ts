import { HttpContext } from '@adonisjs/core/http'
import { NextFn } from '@adonisjs/core/types/http'
import * as limiters from '#start/limiter'

export default class LimiterMiddleware {
  async handle(ctx: HttpContext, next: NextFn, options: { limiter: keyof typeof limiters }) {
    const limiterName = options.limiter
    const middleware = limiters[limiterName]
    if (typeof middleware === 'function') {
      return middleware(ctx, next)
    }
    return next()
  }
}

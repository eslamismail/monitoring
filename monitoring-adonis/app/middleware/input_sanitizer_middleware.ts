import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * InputSanitizerMiddleware trims strings and removes null bytes from all inputs.
 */
export default class InputSanitizerMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (Object.keys(ctx.request.body()).length > 0) {
      ctx.request.updateBody(this.sanitize(ctx.request.body()))
    }

    if (ctx.request.qs()) {
      const sanitizedQs = this.sanitize(ctx.request.qs())
      ctx.request.updateQs(sanitizedQs)
    }

    // Sanitize params if they exist (though usually they are simple strings/numbers)
    if (ctx.params) {
      ctx.params = this.sanitize(ctx.params)
    }

    return next()
  }

  /**
   * Recursively sanitizes data: trims strings and removes null bytes.
   * Skips 'password' fields as approved.
   */
  private sanitize(data: any): any {
    if (typeof data !== 'object' || data === null) {
      return this.sanitizeValue(data)
    }

    if (Array.isArray(data)) {
      return data.map((item) => this.sanitize(item))
    }

    const sanitized: any = {}
    for (const key in data) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        // Skip password fields
        if (key.toLowerCase().includes('password')) {
          sanitized[key] = data[key]
        } else {
          sanitized[key] = this.sanitize(data[key])
        }
      }
    }
    return sanitized
  }

  private sanitizeValue(value: any): any {
    if (typeof value === 'string') {
      // Trim and remove null bytes (\0)
      return value.trim().replace(/\0/g, '')
    }
    return value
  }
}

import app from '@adonisjs/core/services/app'
import { HttpContext, ExceptionHandler } from '@adonisjs/core/http'

export default class HttpExceptionHandler extends ExceptionHandler {
  /**
   * In debug mode, the exception handler will display verbose errors
   * with pretty printed stack traces.
   */
  protected debug = !app.inProduction

  /**
   * The method is used for handling errors and returning
   * response to the client
   */
  async handle(error: any, ctx: HttpContext) {
    const status = error.status || 500
    const isValidation = error.status === 422

    if (app.inProduction) {
      return ctx.response.status(status).send({
        status: 'error',
        data: isValidation ? error.messages : null,
        message: isValidation
          ? 'Validation failed'
          : error.message || 'An internal server error occurred.',
        meta: null,
      })
    }

    // In development, handle validation errors specifically but let others fall through to super for debugging
    if (isValidation) {
      return ctx.response.status(status).send({
        status: 'error',
        data: error.messages,
        message: 'Validation failed',
        meta: null,
      })
    }

    return super.handle(error, ctx)
  }

  /**
   * The method is used to report error to the logging service or
   * the third party error monitoring service.
   *
   * @note You should not attempt to send a response from this method.
   */
  async report(error: unknown, ctx: HttpContext) {
    return super.report(error, ctx)
  }
}

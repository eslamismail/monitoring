import { HttpContext } from '@adonisjs/core/http'
import User from '#models/user'

/**
 * BaseController provides helper methods for consistent API responses.
 */
export default class BaseController {
  /**
   * Send a success response.
   */
  protected success<T>(
    { response }: HttpContext,
    data: T,
    message: string | null = null,
    status: number = 200
  ) {
    return response.status(status).send({
      status: 'success',
      data,
      message,
      meta: null,
    })
  }

  /**
   * Send a paginated response.
   */
  protected paginate({ response }: HttpContext, paginatedData: any, message: string | null = null) {
    const json = typeof paginatedData.toJSON === 'function' ? paginatedData.toJSON() : paginatedData
    const { data, meta, ...extras } = json

    return response.ok({
      status: 'success',
      data,
      message,
      meta,
      ...extras,
    })
  }

  /**
   * Send an error response.
   */
  protected error(
    { response }: HttpContext,
    message: string,
    status: number = 400,
    errors: any = null
  ) {
    return response.status(status).send({
      status: 'error',
      data: errors,
      message,
      meta: null,
    })
  }

  /**
   * Check if user has a specific feature in their active plan.
   */
  protected async checkFeature(ctx: HttpContext, feature: string) {
    const user = ctx.auth.getUserOrFail() as User
    return await user.hasFeature(feature)
  }
}

import { HttpContext } from '@adonisjs/core/http'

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
    const { data, meta } =
      typeof paginatedData.toJSON === 'function' ? paginatedData.toJSON() : paginatedData

    return response.ok({
      status: 'success',
      data,
      message,
      meta,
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
}

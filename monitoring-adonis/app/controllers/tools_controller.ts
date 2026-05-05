import { inject } from '@adonisjs/core'
import { HttpContext } from '@adonisjs/core/http'
import IpService from '#services/ip_service'
import BaseController from '#controllers/base_controller'

@inject()
export default class ToolsController extends BaseController {
  constructor(private ipService: IpService) {
    super()
  }

  /**
   * Look up geolocation info for a given IP address.
   */
  async ipLookup(ctx: HttpContext) {
    const ip = ctx.request.input('ip')

    if (!ip) {
      return this.error(ctx, 'IP address is required', 400)
    }

    const data = await this.ipService.lookup(ip)

    if (!data) {
      return this.error(ctx, 'Failed to retrieve info for this IP or it is a private IP', 404)
    }

    return this.success(ctx, data)
  }
}

import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Device from '#models/device'
import WebserversService from '#services/webservers_service'
import BaseController from '#controllers/base_controller'

@inject()
export default class WebserversController extends BaseController {
  constructor(private webserversService: WebserversService) {
    super()
  }

  async metrics(ctx: HttpContext) {
    const { request } = ctx
    const deviceId = request.param('id')
    const device = await Device.findOrFail(deviceId)

    if (!(await this.checkFeature(ctx, 'Webservers'))) {
      return this.error(
        ctx,
        'Webservers monitoring is not included in your current plan. Please upgrade.',
        403
      )
    }

    try {
      const data = await this.webserversService.getWebservers(device)
      return this.success(ctx, data)
    } catch (e: any) {
      return this.error(ctx, 'Failed to fetch webservers metrics', 500, e.message)
    }
  }

  async action(ctx: HttpContext) {
    const { request, response } = ctx
    const deviceId = request.param('id')
    const name = request.param('name')
    const action = request.param('action')

    const device = await Device.findOrFail(deviceId)

    if (!(await this.checkFeature(ctx, 'Webservers'))) {
      return this.error(ctx, 'Webservers monitoring is not included in your current plan.', 403)
    }

    if (!['start', 'stop', 'restart'].includes(action)) {
      return response.badRequest({ message: 'Invalid action.' })
    }

    try {
      const success = await this.webserversService.executeAction(device, name, action)
      if (success) {
        return this.success(ctx, null, `Webserver ${name} ${action}ed successfully.`)
      } else {
        return this.error(ctx, `Failed to ${action} ${name} webserver.`, 500)
      }
    } catch (e: any) {
      return this.error(ctx, `Action ${action} failed.`, 500, e.message)
    }
  }
}

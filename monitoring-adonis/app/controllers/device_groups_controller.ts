import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import DeviceGroupsService from '#services/device_groups_service'
import { storeDeviceGroupValidator, updateDeviceGroupValidator } from '#validators/device_group'

import BaseController from '#controllers/base_controller'

@inject()
export default class DeviceGroupsController extends BaseController {
  constructor(private deviceGroupsService: DeviceGroupsService) {
    super()
  }

  /**
   * List all device groups.
   */
  async index(ctx: HttpContext) {
    const data = await this.deviceGroupsService.index(ctx.auth.user!)
    return this.success(ctx, data)
  }

  /**
   * Create a new device group.
   */
  async store(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(storeDeviceGroupValidator)
    const result = await this.deviceGroupsService.create(ctx.auth.user!, data)
    return this.success(ctx, result, 'Device group created successfully', 201)
  }

  /**
   * Show a single device group with its devices.
   */
  async show(ctx: HttpContext) {
    const data = await this.deviceGroupsService.show(ctx.params.id, ctx.auth.user!)
    return this.success(ctx, data)
  }

  /**
   * Update a device group.
   */
  async update(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(updateDeviceGroupValidator)
    const result = await this.deviceGroupsService.update(ctx.params.id, ctx.auth.user!, data)
    return this.success(ctx, result, 'Device group updated successfully')
  }

  /**
   * Delete a device group.
   */
  async destroy(ctx: HttpContext) {
    await this.deviceGroupsService.destroy(ctx.params.id, ctx.auth.user!)
    return this.success(ctx, null, 'Device group deleted successfully')
  }
}

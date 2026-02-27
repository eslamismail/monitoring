import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import DeviceGroupsService from '#services/device_groups_service'
import { storeDeviceGroupValidator, updateDeviceGroupValidator } from '#validators/device_group'

@inject()
export default class DeviceGroupsController {
  constructor(private deviceGroupsService: DeviceGroupsService) {}

  /**
   * List all device groups.
   */
  async index() {
    return this.deviceGroupsService.findAll()
  }

  /**
   * Create a new device group.
   */
  async store({ request }: HttpContext) {
    const data = await request.validateUsing(storeDeviceGroupValidator)
    return this.deviceGroupsService.create(data)
  }

  /**
   * Show a single device group with its devices.
   */
  async show({ params }: HttpContext) {
    return this.deviceGroupsService.findOne(params.id)
  }

  /**
   * Update a device group.
   */
  async update({ params, request }: HttpContext) {
    const data = await request.validateUsing(updateDeviceGroupValidator)
    return this.deviceGroupsService.update(params.id, data)
  }

  /**
   * Delete a device group.
   */
  async destroy({ params }: HttpContext) {
    await this.deviceGroupsService.remove(params.id)
    return { success: true }
  }
}

import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import DeviceGroupsService from '#services/device_groups_service'

@inject()
export default class DeviceGroupsController {
  constructor(private service: DeviceGroupsService) {}

  async index() {
    return this.service.findAll()
  }

  async store({ request }: HttpContext) {
    return this.service.create(request.all())
  }

  async show({ params }: HttpContext) {
    return this.service.findOne(params.id)
  }

  async update({ params, request }: HttpContext) {
    return this.service.update(params.id, request.all())
  }

  async destroy({ params }: HttpContext) {
    await this.service.remove(params.id)
    return { success: true }
  }
}

import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import DevicesService from '#services/devices_service'

@inject()
export default class DeviceController {
  constructor(private devicesService: DevicesService) {}

  /**
   * List devices
   */
  async index({ request }: HttpContext) {
    const query = request.qs()
    return this.devicesService.findAll(query)
  }

  /**
   * Create new device
   */
  async store({ request, auth }: HttpContext) {
    const data = request.all()
    const user = auth.getUserOrFail()
    return this.devicesService.create(data, user.id)
  }

  /**
   * Get device groups
   */
  async groups() {
    return this.devicesService.getGroups()
  }

  /**
   * Test connection
   */
  async testConnection({ request }: HttpContext) {
    const data = request.all()
    return this.devicesService.testConnection(data)
  }

  /**
   * Show device details
   */
  async show({ params }: HttpContext) {
    return this.devicesService.getShowData(params.id)
  }

  /**
   * Update device
   */
  async update({ params, request }: HttpContext) {
    const data = request.all()
    return this.devicesService.update(params.id, data)
  }

  /**
   * Remove device
   */
  async destroy({ params }: HttpContext) {
    await this.devicesService.remove(params.id)
    return { success: true }
  }

  /**
   * Trigger manual poll
   */
  async poll({ params }: HttpContext) {
    await this.devicesService.poll(params.id)
    return { success: true }
  }

  /**
   * Get device metrics history
   */
  async metrics({ params, request }: HttpContext) {
    const limit = request.input('limit')
    const hours = request.input('hours')
    const minutes = request.input('minutes')
    return this.devicesService.getMetrics(
      params.id,
      limit ? Number.parseInt(limit, 10) : undefined,
      hours ? Number.parseInt(hours, 10) : undefined,
      minutes ? Number.parseInt(minutes, 10) : undefined
    )
  }

  /**
   * Get device processes
   */
  async processes({ params }: HttpContext) {
    return this.devicesService.getProcesses(params.id)
  }
}

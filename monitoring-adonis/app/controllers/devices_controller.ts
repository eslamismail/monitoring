import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import DevicesService from '../services/devices_service.js'
import User from '#models/user'
import {
  storeDeviceValidator,
  updateDeviceValidator,
  testConnectionValidator,
} from '#validators/device'

@inject()
export default class DevicesController {
  constructor(private devicesService: DevicesService) {}

  /**
   * List devices with optional filtering and pagination.
   */
  async index({ request }: HttpContext) {
    const query = request.qs()
    return this.devicesService.findAll(query)
  }

  /**
   * Create a new device.
   */
  async store({ request, auth }: HttpContext) {
    const data = await request.validateUsing(storeDeviceValidator)
    const user = auth.getUserOrFail() as unknown as User
    return this.devicesService.create(data, user.id)
  }

  /**
   * Get device groups.
   */
  async groups() {
    return this.devicesService.getGroups()
  }

  /**
   * Get batch AI predictions for all active devices.
   */
  async getAiPredictions() {
    return this.devicesService.getAllAiPredictions()
  }

  /**
   * Test SNMP connection to a device.
   */
  async testConnection({ request }: HttpContext) {
    const data = await request.validateUsing(testConnectionValidator)

    return this.devicesService.testConnection(data)
  }

  /**
   * Show device details with metrics and incidents.
   */
  async show({ params }: HttpContext) {
    return this.devicesService.getShowData(params.id)
  }

  /**
   * Update device details.
   */
  async update({ params, request }: HttpContext) {
    const data = await request.validateUsing(updateDeviceValidator)
    return this.devicesService.update(params.id, data)
  }

  /**
   * Delete a device.
   */
  async destroy({ params }: HttpContext) {
    await this.devicesService.remove(params.id)
    return { success: true }
  }

  /**
   * Trigger a manual poll for a device.
   */
  async poll({ params }: HttpContext) {
    await this.devicesService.poll(params.id)
    return { success: true }
  }

  /**
   * Train/Retrain ML model for a specific device.
   */
  async train({ params }: HttpContext) {
    return this.devicesService.trainModel(params.id)
  }

  /**
   * Get device metrics history (for charts).
   */
  async metrics({ params, request }: HttpContext) {
    const query = {
      hours: request.input('hours') ? Number(request.input('hours')) : undefined,
      minutes: request.input('minutes') ? Number(request.input('minutes')) : undefined,
      metric_type: request.input('metric_type') || undefined,
    }
    return this.devicesService.getMetrics(params.id, query)
  }

  /**
   * Get running processes on a device.
   */
  async processes({ params }: HttpContext) {
    return this.devicesService.getProcesses(params.id)
  }

  /**
   * Get paginated metrics history for a device (for data table).
   */
  async metricsHistory({ params, request }: HttpContext) {
    const query = {
      page: request.input('page') ? Number(request.input('page')) : undefined,
      limit: request.input('limit') ? Number(request.input('limit')) : undefined,
      metric_type: request.input('metric_type') || undefined,
      hours: request.input('hours') ? Number(request.input('hours')) : undefined,
    }
    return this.devicesService.getMetricsHistory(params.id, query)
  }
}

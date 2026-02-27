import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AlertsService from '#services/alerts_service'
import { storeAlertValidator, updateAlertValidator } from '#validators/alert'

@inject()
export default class AlertsController {
  constructor(private alertsService: AlertsService) {}

  /**
   * List alerts with optional filtering and pagination.
   */
  async index({ request }: HttpContext) {
    return this.alertsService.findAll(request.qs())
  }

  /**
   * Create a new alert rule.
   */
  async store({ request }: HttpContext) {
    const data = await request.validateUsing(storeAlertValidator)
    return this.alertsService.create(data)
  }

  /**
   * Show a single alert.
   */
  async show({ params }: HttpContext) {
    return this.alertsService.findOne(params.id)
  }

  /**
   * Update an alert rule.
   */
  async update({ params, request }: HttpContext) {
    const data = await request.validateUsing(updateAlertValidator)
    return this.alertsService.update(params.id, data)
  }

  /**
   * Delete an alert rule.
   */
  async destroy({ params }: HttpContext) {
    await this.alertsService.remove(params.id)
    return { success: true }
  }

  /**
   * Toggle alert active status.
   */
  async toggle({ params }: HttpContext) {
    return this.alertsService.toggle(params.id)
  }
}

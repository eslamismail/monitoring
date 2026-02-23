import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AlertsService from '#services/alerts_service'

@inject()
export default class AlertController {
  constructor(private alertsService: AlertsService) {}

  async index({ request }: HttpContext) {
    return this.alertsService.findAll(request.qs())
  }

  async store({ request }: HttpContext) {
    return this.alertsService.create(request.all())
  }

  async show({ params }: HttpContext) {
    return this.alertsService.findOne(params.id)
  }

  async update({ params, request }: HttpContext) {
    return this.alertsService.update(params.id, request.all())
  }

  async destroy({ params }: HttpContext) {
    await this.alertsService.remove(params.id)
    return { success: true }
  }

  async toggle({ params }: HttpContext) {
    return this.alertsService.toggle(params.id)
  }
}

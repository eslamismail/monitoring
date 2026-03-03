import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import IncidentsService from '#services/incidents_service'
import User from '#models/user'
import { updateIncidentStatusValidator } from '#validators/settings'

@inject()
export default class IncidentsController {
  constructor(private incidentsService: IncidentsService) {}

  /**
   * List incidents with optional filtering and pagination.
   */
  async index({ request }: HttpContext) {
    return this.incidentsService.findAll(request.qs())
  }

  /**
   * Get incident statistics.
   */
  async stats() {
    return this.incidentsService.getStats()
  }

  /**
   * Show a single incident.
   */
  async show({ params }: HttpContext) {
    return this.incidentsService.findOne(params.id)
  }

  /**
   * Get incident history for the same device.
   */
  async history({ params }: HttpContext) {
    const incident = await this.incidentsService.findOne(params.id)
    return this.incidentsService.findAll({
      device_id: incident.deviceId,
      limit: 10,
    })
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge({ params, auth, request }: HttpContext) {
    const user = auth.getUserOrFail() as unknown as User
    const { notes } = await request.validateUsing(updateIncidentStatusValidator)
    return this.incidentsService.acknowledge(params.id, user.id, notes)
  }

  /**
   * Resolve an incident.
   */
  async resolve({ params, request }: HttpContext) {
    const { notes } = await request.validateUsing(updateIncidentStatusValidator)
    return this.incidentsService.resolve(params.id, notes)
  }
}

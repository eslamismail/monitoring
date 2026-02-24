import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import IncidentsService from '#services/incidents_service'

@inject()
export default class IncidentController {
  constructor(private incidentsService: IncidentsService) {}

  async index({ request }: HttpContext) {
    return this.incidentsService.findAll(request.qs())
  }

  async stats() {
    return this.incidentsService.getStats()
  }

  async show({ params }: HttpContext) {
    return this.incidentsService.findOne(params.id)
  }

  async history({ params }: HttpContext) {
    // Return other incidents for the same device/alert to act as history
    const incident = await this.incidentsService.findOne(params.id)
    return this.incidentsService.findAll({
      device_id: incident.deviceId,
      limit: 10,
    })
  }

  async acknowledge({ params, auth, request }: HttpContext) {
    const user = auth.getUserOrFail()
    const notes = request.input('notes')
    return this.incidentsService.acknowledge(params.id, user.id, notes)
  }

  async resolve({ params, request }: HttpContext) {
    const notes = request.input('notes')
    return this.incidentsService.resolve(params.id, notes)
  }
}

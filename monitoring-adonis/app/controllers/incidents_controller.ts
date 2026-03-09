import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import IncidentsService from '#services/incidents_service'
import User from '#models/user'
import { updateIncidentStatusValidator } from '#validators/settings'

import BaseController from '#controllers/base_controller'

@inject()
export default class IncidentsController extends BaseController {
  constructor(private incidentsService: IncidentsService) {
    super()
  }

  /**
   * List incidents with optional filtering and pagination.
   */
  async index(ctx: HttpContext) {
    const data = await this.incidentsService.index(ctx.request.qs())
    return this.paginate(ctx, data)
  }

  /**
   * Get incident statistics.
   */
  async stats(ctx: HttpContext) {
    const data = await this.incidentsService.getStats()
    return this.success(ctx, data)
  }

  /**
   * Show a single incident.
   */
  async show(ctx: HttpContext) {
    const data = await this.incidentsService.show(ctx.params.id)
    return this.success(ctx, data)
  }

  /**
   * Get incident history for the same device.
   */
  async history(ctx: HttpContext) {
    const incident = await this.incidentsService.show(ctx.params.id)
    const data = await this.incidentsService.index({
      device_id: incident.deviceId,
      limit: 10,
    })
    return this.paginate(ctx, data)
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as unknown as User
    const { notes } = await ctx.request.validateUsing(updateIncidentStatusValidator)
    const result = await this.incidentsService.acknowledge(ctx.params.id, user.id, notes)
    return this.success(ctx, result, 'Incident acknowledged')
  }

  /**
   * Resolve an incident.
   */
  async resolve(ctx: HttpContext) {
    const { notes } = await ctx.request.validateUsing(updateIncidentStatusValidator)
    const result = await this.incidentsService.resolve(ctx.params.id, notes)
    return this.success(ctx, result, 'Incident resolved')
  }

  /**
   * Get forensic report for an incident.
   */
  async forensic(ctx: HttpContext) {
    const data = await this.incidentsService.getForensicReport(ctx.params.id)
    if (!data) {
      return this.error(ctx, 'Forensic data not found for this incident', 404)
    }
    return this.success(ctx, data)
  }
}

import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import IncidentsService from '#services/incidents_service'
import User from '#models/user'
import { updateIncidentStatusValidator } from '#validators/settings'
import { listQueryValidator } from '#validators/common'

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
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.incidentsService.index(
      user,
      await ctx.request.validateUsing(listQueryValidator)
    )
    return this.paginate(ctx, data)
  }

  /**
   * Get incident statistics.
   */
  async stats(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.incidentsService.getStats(user)
    return this.success(ctx, data)
  }

  /**
   * Show a single incident.
   */
  async show(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.incidentsService.show(ctx.params.id, user)
    return this.success(ctx, data)
  }

  /**
   * Get incident history for the same device.
   */
  async history(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const incident = await this.incidentsService.show(ctx.params.id, user)
    const data = await this.incidentsService.index(user, {
      device_id: incident.device_id,
      limit: 10,
    })
    return this.paginate(ctx, data)
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const { notes } = await ctx.request.validateUsing(updateIncidentStatusValidator)
    const result = await this.incidentsService.acknowledge(ctx.params.id, user, notes)
    const stats = await this.incidentsService.getStats(user)
    return this.success(ctx, { ...result.serialize(), stats }, 'Incident acknowledged')
  }

  /**
   * Resolve an incident.
   */
  async resolve(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const { notes } = await ctx.request.validateUsing(updateIncidentStatusValidator)
    const result = await this.incidentsService.resolve(ctx.params.id, user, notes)
    const stats = await this.incidentsService.getStats(user)
    return this.success(ctx, { ...result.serialize(), stats }, 'Incident resolved')
  }

  /**
   * Get forensic report for an incident.
   */
  async forensic(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const data = await this.incidentsService.getForensicReport(ctx.params.id, user)
    if (!data) {
      return this.error(ctx, 'Forensic data not found for this incident', 404)
    }
    return this.success(ctx, data)
  }
}

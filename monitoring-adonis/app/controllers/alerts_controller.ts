import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AlertsService from '#services/alerts_service'
import { storeAlertValidator, updateAlertValidator } from '#validators/alert'
import { listQueryValidator } from '#validators/common'

import BaseController from '#controllers/base_controller'

@inject()
export default class AlertsController extends BaseController {
  constructor(private alertsService: AlertsService) {
    super()
  }

  /**
   * List alerts with optional filtering and pagination.
   */
  async index(ctx: HttpContext) {
    const data = await this.alertsService.index(
      ctx.auth.user!,
      await ctx.request.validateUsing(listQueryValidator)
    )
    return this.paginate(ctx, data)
  }

  /**
   * Create a new alert rule.
   */
  async store(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(storeAlertValidator)
    const alert = await this.alertsService.create(ctx.auth.user!, data)
    return this.success(ctx, alert, 'Alert rule created successfully', 201)
  }

  /**
   * Show a single alert.
   */
  async show(ctx: HttpContext) {
    const alert = await this.alertsService.show(ctx.params.id, ctx.auth.user!)
    return this.success(ctx, alert)
  }

  /**
   * Update an alert rule.
   */
  async update(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(updateAlertValidator)
    const alert = await this.alertsService.update(ctx.params.id, ctx.auth.user!, data)
    return this.success(ctx, alert, 'Alert rule updated successfully')
  }

  /**
   * Delete an alert rule.
   */
  async destroy(ctx: HttpContext) {
    await this.alertsService.destroy(ctx.params.id, ctx.auth.user!)
    return this.success(ctx, null, 'Alert rule deleted successfully')
  }

  /**
   * Toggle alert active status.
   */
  async toggle(ctx: HttpContext) {
    const isActive = ctx.request.input('is_active')
    const alert = await this.alertsService.toggle(ctx.params.id, ctx.auth.user!, isActive)
    return this.success(ctx, alert, 'Alert status toggled')
  }
}

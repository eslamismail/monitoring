import { inject } from '@adonisjs/core'
import DashboardService from '#services/dashboard_service'
import User from '#models/user'

import BaseController from '#controllers/base_controller'
import { HttpContext } from '@adonisjs/core/http'

@inject()
export default class DashboardController extends BaseController {
  constructor(private dashboardService: DashboardService) {
    super()
  }

  /**
   * Get dashboard overview statistics.
   */
  async index(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))
    const data = await this.dashboardService.getStats(isAdmin ? null : user.id)
    return this.success(ctx, data)
  }

  /**
   * Get all devices with their latest metrics for the dashboard grid.
   */
  async devices(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))
    const data = await this.dashboardService.getDevicesWithLatestMetrics(isAdmin ? null : user.id)
    return this.success(ctx, data)
  }

  /**
   * Get chart data for the dashboard time-series charts.
   */
  async chart(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail() as User
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))
    const data = await this.dashboardService.getChartData(isAdmin ? null : user.id)
    return this.success(ctx, data)
  }
}

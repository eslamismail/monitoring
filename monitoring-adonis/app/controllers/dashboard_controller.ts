import { inject } from '@adonisjs/core'
import DashboardService from '#services/dashboard_service'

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
    const data = await this.dashboardService.getStats()
    return this.success(ctx, data)
  }

  /**
   * Get all devices with their latest metrics for the dashboard grid.
   */
  async devices(ctx: HttpContext) {
    const data = await this.dashboardService.getDevicesWithLatestMetrics()
    return this.success(ctx, data)
  }

  /**
   * Get chart data for the dashboard time-series charts.
   */
  async chart(ctx: HttpContext) {
    const data = await this.dashboardService.getChartData()
    return this.success(ctx, data)
  }
}

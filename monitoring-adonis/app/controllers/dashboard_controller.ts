import { inject } from '@adonisjs/core'
import DashboardService from '#services/dashboard_service'

@inject()
export default class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  /**
   * Get dashboard overview statistics.
   */
  async index() {
    return this.dashboardService.getStats()
  }

  /**
   * Get all devices with their latest metrics for the dashboard grid.
   */
  async devices() {
    return this.dashboardService.getDevicesWithLatestMetrics()
  }

  /**
   * Get chart data for the dashboard time-series charts.
   */
  async chart() {
    return this.dashboardService.getChartData()
  }
}

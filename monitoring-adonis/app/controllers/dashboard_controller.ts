import { inject } from '@adonisjs/core'
import DashboardService from '#services/dashboard_service'

@inject()
export default class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  async index() {
    return this.dashboardService.getStats()
  }

  async devices() {
    return this.dashboardService.getDevicesWithLatestMetrics()
  }

  async chart() {
    return this.dashboardService.getChartData()
  }
}

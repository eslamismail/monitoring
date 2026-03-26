import { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import BaseController from '#controllers/base_controller'
import LogsService from '#services/logs_service'

@inject()
export default class LogsController extends BaseController {
  constructor(private logsService: LogsService) {
    super()
  }

  async index(ctx: HttpContext) {
    const { request } = ctx
    const result = await this.logsService.getLogs({
      page: request.input('page', 1),
      perPage: request.input('perPage', 50),
      search: request.input('search', '').toLowerCase(),
      level: request.input('level'),
    })
    return this.paginate(ctx, result)
  }

  async destroy(ctx: HttpContext) {
    try {
      this.logsService.clearLogs()
    } catch {
      return this.error(ctx, 'Failed to clear logs', 500)
    }
    return this.success(ctx, null, 'Logs cleared successfully')
  }
}

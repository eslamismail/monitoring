import { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import BaseController from '#controllers/base_controller'
import LogsService from '#services/logs_service'
import { listQueryValidator } from '#validators/common'

@inject()
export default class LogsController extends BaseController {
  constructor(private logsService: LogsService) {
    super()
  }

  async index(ctx: HttpContext) {
    const query = await ctx.request.validateUsing(listQueryValidator)
    const result = await this.logsService.getLogs({
      page: query.page || 1,
      perPage: query.limit || 50,
      search: (query.search || '').toLowerCase(),
      level: query.status, // mapping status to level for logs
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

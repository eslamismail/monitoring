import { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import BaseController from '#controllers/base_controller'
import AgentService from '#services/agent_service'
import Device from '#models/device'

@inject()
export default class AgentController extends BaseController {
  constructor(private agentService: AgentService) {
    super()
  }

  public async download({ response }: HttpContext) {
    const archive = this.agentService.createArchive()

    response.header('Content-Type', 'application/zip')
    response.header('Content-Disposition', `attachment; filename="agent-${Date.now()}.zip"`)

    return response.stream(archive)
  }

  public async update(ctx: HttpContext) {
    const { params, logger } = ctx
    try {
      const device = await Device.findOrFail(params.id)

      if (device.connection_type !== 'local_agent') {
        return this.error(ctx, 'Device is not a local agent', 400)
      }

      const archive = this.agentService.createArchive()

      const chunks: Buffer[] = []
      for await (const chunk of archive) {
        chunks.push(chunk)
      }
      const zipBuffer = Buffer.concat(chunks)

      await this.agentService.updateAgent(device, zipBuffer)

      return this.success(ctx, null, 'Agent update triggered successfully')
    } catch (error: any) {
      logger.error(`[AgentController] Update error: ${error.message}`)
      return this.error(ctx, error.message || 'Failed to update agent', 500)
    }
  }
}

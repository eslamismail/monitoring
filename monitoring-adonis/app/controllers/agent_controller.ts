import { HttpContext } from '@adonisjs/core/http'
import path from 'path'
import { fileURLToPath } from 'url'
import archiver from 'archiver'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import BaseController from '#controllers/base_controller'
import AgentService from '#services/agent_service'
import { inject } from '@adonisjs/core'
import Device from '#models/device'

@inject()
export default class AgentController extends BaseController {
  constructor(private agentService: AgentService) {
    super()
  }

  private createZipStream(logger: any) {
    const projectRoot = path.resolve(__dirname, '..', '..')
    const agentDir = path.resolve(projectRoot, '..', 'monitoring-node-service')

    const archive = archiver('zip', {
      zlib: { level: 6 }, // Faster compression
    })

    // Handle archiver warnings and errors
    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        logger.warn(`[AgentController] Archiver warning: ${err.message}`)
      } else {
        logger.error(`[AgentController] Archiver error: ${err.message}`)
      }
    })

    archive.on('error', (err) => {
      logger.error(`[AgentController] Archiver archive error: ${err.message}`)
    })

    // Add files
    archive.directory(path.join(agentDir, 'src/'), 'src')
    archive.file(path.join(agentDir, 'package.json'), { name: 'package.json' })
    archive.file(path.join(agentDir, 'package-lock.json'), { name: 'package-lock.json' })
    archive.file(path.join(agentDir, '.env.example'), { name: '.env.example' })

    archive.finalize()

    return archive
  }

  public async download({ response, logger }: HttpContext) {
    const archive = this.createZipStream(logger)

    // Set headers for file download
    response.header('Content-Type', 'application/zip')
    response.header('Content-Disposition', `attachment; filename="agent-${Date.now()}.zip"`)

    // Stream directly to response
    return response.stream(archive)
  }

  public async update(ctx: HttpContext) {
    const { params, logger } = ctx
    try {
      const device = await Device.findOrFail(params.id)

      if (device.connection_type !== 'local_agent') {
        return this.error(ctx, 'Device is not a local agent', 400)
      }

      const archive = this.createZipStream(logger)

      // Collect the archive into a buffer
      const chunks: any[] = []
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

import { HttpContext } from '@adonisjs/core/http'
import path from 'path'
import { fileURLToPath } from 'url'
import archiver from 'archiver'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import BaseController from '#controllers/base_controller'

export default class AgentController extends BaseController {
  constructor() {
    super()
  }

  public async download({ response, logger }: HttpContext) {
    const projectRoot = path.resolve(__dirname, '..', '..')
    const agentDir = path.resolve(projectRoot, '..', 'monitoring-node-service')

    const archive = archiver('zip', {
      zlib: { level: 6 }, // Faster compression
    })

    // Set headers for file download
    response.header('Content-Type', 'application/zip')
    response.header('Content-Disposition', `attachment; filename="agent-${Date.now()}.zip"`)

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

    // Stream directly to response
    const stream = response.stream(archive, (error: any) => {
      if (error) {
        logger.error(`[AgentController] Streaming error: ${error.message}`)
        return [error.message, error.status || 500]
      }
      return ['', 200]
    })

    // Add files
    archive.directory(path.join(agentDir, 'src/'), 'src')
    archive.file(path.join(agentDir, 'package.json'), { name: 'package.json' })
    archive.file(path.join(agentDir, 'package-lock.json'), { name: 'package-lock.json' })
    archive.file(path.join(agentDir, '.env.example'), { name: '.env.example' })

    // Finalize the archive
    archive.finalize()

    return stream
  }
}

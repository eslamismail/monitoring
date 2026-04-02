import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import Device from '#models/device'
import DockerService from '#services/docker_service'
import BaseController from '#controllers/base_controller'

@inject()
export default class DockerController extends BaseController {
  constructor(private dockerService: DockerService) {
    super()
  }

  async metrics({ request, response }: HttpContext) {
    const deviceId = request.param('id')
    const device = await Device.findOrFail(deviceId)

    if (!device.has_docker) {
      return response.badRequest({ message: 'Device does not have docker support enabled.' })
    }

    try {
      const metrics = await this.dockerService.getMetrics(device)
      return this.success({ response } as any, metrics)
    } catch (e: any) {
      return this.error({ response } as any, 'Failed to fetch docker metrics', 500, e.message)
    }
  }

  async action({ request, response }: HttpContext) {
    const deviceId = request.param('id')
    const containerId = request.param('containerId')
    const action = request.param('action')

    const device = await Device.findOrFail(deviceId)

    if (!device.has_docker) {
      return response.badRequest({ message: 'Device does not have docker support enabled.' })
    }

    if (!['start', 'stop', 'restart'].includes(action)) {
      return response.badRequest({ message: 'Invalid action.' })
    }

    try {
      let success = false
      if (action === 'start') success = await this.dockerService.startContainer(device, containerId)
      if (action === 'stop') success = await this.dockerService.stopContainer(device, containerId)
      if (action === 'restart')
        success = await this.dockerService.restartContainer(device, containerId)

      if (success) {
        // Emit instant status change and refresh metrics
        const newStatus =
          action === 'start' ? 'running' : action === 'stop' ? 'stopped' : 'restarting'
        await this.dockerService.emitStatusChange(device, containerId, newStatus)

        // Trigger a background broadcast to refresh everything else
        this.dockerService.broadcastMetrics(device).catch(() => {})

        return this.success({ response } as any, null, `Container ${action}ed successfully.`)
      } else {
        return this.error({ response } as any, `Failed to ${action} container.`, 500)
      }
    } catch (e: any) {
      return this.error({ response } as any, `Action ${action} failed.`, 500, e.message)
    }
  }

  async logs({ request, response }: HttpContext) {
    const deviceId = request.param('id')
    const containerId = request.param('containerId')
    const device = await Device.findOrFail(deviceId)

    if (!device.has_docker) {
      return response.badRequest({ message: 'Device does not have docker support enabled.' })
    }

    try {
      const logs = await this.dockerService.getLogs(device, containerId)
      return this.success({ response } as any, { logs })
    } catch (e: any) {
      return this.error({ response } as any, 'Failed to fetch container logs', 500, e.message)
    }
  }

  async verify({ request, response }: HttpContext) {
    const deviceId = request.param('id')
    const device = await Device.findOrFail(deviceId)

    try {
      const hasDocker = await this.dockerService.verifyAndSavePresence(device)
      return this.success(
        { response } as any,
        { hasDocker },
        hasDocker ? 'Docker detected and enabled.' : 'Docker not detected on this host.'
      )
    } catch (e: any) {
      return this.error({ response } as any, 'Verification failed', 500, e.message)
    }
  }
}

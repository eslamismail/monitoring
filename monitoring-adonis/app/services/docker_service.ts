import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import Device from '#models/device'
import { IDockerProvider, DockerContainer } from './docker/docker_provider.js'
import { AgentDockerProvider } from './docker/providers/agent_provider.js'
import { WinRMDockerProvider } from './docker/providers/winrm_provider.js'
import { SNMPDockerProvider } from './docker/providers/snmp_provider.js'
import type BroadcastService from '#services/broadcast_service'

@inject()
export default class DockerService {
  private providers: IDockerProvider[]

  constructor() {
    this.providers = [
      new AgentDockerProvider(),
      new WinRMDockerProvider(),
      new SNMPDockerProvider(),
    ]
  }

  private async getBroadcastService(): Promise<BroadcastService> {
    const { default: service } = await import('#services/broadcast_service')
    return await app.container.make(service)
  }

  private getProvider(device: Device): IDockerProvider {
    const provider = this.providers.find((p) => p.supports(device))
    if (!provider) {
      throw new Error(`No Docker provider found for connection type: ${device.connection_type}`)
    }
    return provider
  }

  async getMetrics(device: Device): Promise<DockerContainer[]> {
    const provider = this.getProvider(device)
    return provider.getMetrics(device)
  }

  /**
   * Periodically fetch metrics and broadcast to the device's socket room.
   */
  async broadcastMetrics(device: Device): Promise<void> {
    try {
      const metrics = await this.getMetrics(device)
      const broadcast = await this.getBroadcastService()
      await broadcast.emit(`room:device:${device.id}:live`, 'docker_metrics_update', {
        device_id: device.id,
        containers: metrics,
      })
    } catch (err) {
      // Silent error for periodic broadcast to avoid breaking the background loop
    }
  }

  /**
   * Instantly notify listeners of a container status change.
   */
  async emitStatusChange(device: Device, containerId: string, status: string): Promise<void> {
    const broadcast = await this.getBroadcastService()
    await broadcast.emit(`room:device:${device.id}:live`, 'container:status_changed', {
      deviceId: device.id,
      containerId,
      status,
    })
  }

  async startContainer(device: Device, containerId: string): Promise<boolean> {
    const provider = this.getProvider(device)
    return provider.startContainer(device, containerId)
  }

  async stopContainer(device: Device, containerId: string): Promise<boolean> {
    const provider = this.getProvider(device)
    return provider.stopContainer(device, containerId)
  }

  async restartContainer(device: Device, containerId: string): Promise<boolean> {
    const provider = this.getProvider(device)
    return provider.restartContainer(device, containerId)
  }

  async getLogs(device: Device, containerId: string): Promise<string> {
    const provider = this.getProvider(device)
    return provider.getLogs(device, containerId)
  }

  async verifyAndSavePresence(device: Device): Promise<boolean> {
    try {
      const provider = this.getProvider(device)
      const hasDocker = await provider.checkDockerPresence(device)

      device.has_docker = hasDocker
      await device.save()

      return hasDocker
    } catch {
      return false
    }
  }

  async checkAvailability(device: Device): Promise<boolean> {
    try {
      const provider = this.getProvider(device)
      return await provider.checkDockerPresence(device)
    } catch {
      return false
    }
  }
}

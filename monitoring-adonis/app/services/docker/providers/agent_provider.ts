import got from 'got'
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'
import { IDockerProvider, DockerContainer } from '../docker_provider.js'

export class AgentDockerProvider implements IDockerProvider {
  supports(device: Device): boolean {
    return device.connection_type === 'local_agent'
  }

  private getBaseUrl(device: Device): string {
    const protocol = device.agent_use_https ? 'https' : 'http'
    const port = device.agent_port || 3001
    return `${protocol}://${device.ip_address}:${port}`
  }

  async getMetrics(device: Device): Promise<DockerContainer[]> {
    if (!device.agent_token) return []

    try {
      const url = `${this.getBaseUrl(device)}/docker/containers`
      const data = await got(url, {
        headers: { 'x-auth-token': device.agent_token },
        timeout: { request: 10000 },
        https: { rejectUnauthorized: false },
      }).json<any[]>()

      if (!Array.isArray(data)) return []

      return data.map((container) => ({
        id: container.id,
        name: container.name,
        image: container.image,
        state: container.state,
        status: container.status,
        cpu_percent: container.cpu_percent ?? null,
        memory_usage: container.memory_usage ?? null,
        memory_percent: container.memory_percent ?? null,
        network_rx: container.network_rx ?? null,
        network_tx: container.network_tx ?? null,
        created_at: container.created_at ?? null,
        ports: container.ports ?? null,
        internal_ip: container.internal_ip ?? null,
        subnet: container.subnet ?? null,
        gateway: container.gateway ?? null,
      }))
    } catch (e: any) {
      logger.error(`Docker agent metrics failed for device ${device.id}: ${e.message}`)
      throw new Error(`Failed to connect to Docker agent: ${e.message}`)
    }
  }

  async startContainer(device: Device, containerId: string): Promise<boolean> {
    if (!device.agent_token) return false
    try {
      const resp = await got.post(
        `${this.getBaseUrl(device)}/docker/containers/${containerId}/start`,
        {
          headers: { 'x-auth-token': device.agent_token },
          timeout: { request: 5000 },
          https: { rejectUnauthorized: false },
        }
      )
      return resp.statusCode >= 200 && resp.statusCode < 300
    } catch (e: any) {
      logger.error(`Failed to start container ${containerId} via agent: ${e.message}`)
      return false
    }
  }

  async stopContainer(device: Device, containerId: string): Promise<boolean> {
    if (!device.agent_token) return false
    try {
      const resp = await got.post(
        `${this.getBaseUrl(device)}/docker/containers/${containerId}/stop`,
        {
          headers: { 'x-auth-token': device.agent_token },
          timeout: { request: 5000 },
          https: { rejectUnauthorized: false },
        }
      )
      return resp.statusCode >= 200 && resp.statusCode < 300
    } catch (e: any) {
      logger.error(`Failed to stop container ${containerId} via agent: ${e.message}`)
      return false
    }
  }

  async restartContainer(device: Device, containerId: string): Promise<boolean> {
    if (!device.agent_token) return false
    try {
      const resp = await got.post(
        `${this.getBaseUrl(device)}/docker/containers/${containerId}/restart`,
        {
          headers: { 'x-auth-token': device.agent_token },
          timeout: { request: 5000 },
          https: { rejectUnauthorized: false },
        }
      )
      return resp.statusCode >= 200 && resp.statusCode < 300
    } catch (e: any) {
      logger.error(`Failed to restart container ${containerId} via agent: ${e.message}`)
      return false
    }
  }

  async getLogs(device: Device, containerId: string): Promise<string> {
    if (!device.agent_token) return 'Agent token missing.'
    try {
      const url = `${this.getBaseUrl(device)}/docker/containers/${containerId}/logs?tail=100`
      const resp = await got(url, {
        headers: { 'x-auth-token': device.agent_token },
        timeout: { request: 10000 },
        https: { rejectUnauthorized: false },
      })
      return resp.body
    } catch (e: any) {
      logger.error(`Failed to fetch logs for container ${containerId} via agent: ${e.message}`)
      return `Error: ${e.message}`
    }
  }

  async checkDockerPresence(device: Device): Promise<boolean> {
    if (!device.agent_token) return false

    // 1. Try listing containers (proves daemon is running and socket accessible)
    try {
      const resp = await got(`${this.getBaseUrl(device)}/docker/containers`, {
        headers: { 'x-auth-token': device.agent_token },
        timeout: { request: 3000 },
        https: { rejectUnauthorized: false },
      })
      if (resp.statusCode === 200) return true
    } catch (e) {
      // Ignore and try next method
    }

    // 2. Try 'docker -v' via execution (proves docker is installed)
    try {
      const resp = await got
        .post(`${this.getBaseUrl(device)}/execute`, {
          headers: { 'x-auth-token': device.agent_token },
          json: { command: 'docker -v' },
          timeout: { request: 3000 },
          https: { rejectUnauthorized: false },
        })
        .json<any>()

      return !!resp && !!resp.result && resp.result.toLowerCase().includes('docker version')
    } catch {
      return false
    }
  }
}

import Device from '#models/device'
import { IDockerProvider, DockerContainer } from '../docker_provider.js'
import logger from '@adonisjs/core/services/logger'
import SnmpService from '#services/snmp_service'
import { STANDARD_OIDS } from '#models/metric'
import app from '@adonisjs/core/services/app'

export class SNMPDockerProvider implements IDockerProvider {
  supports(device: Device): boolean {
    return device.connection_type === 'snmp'
  }

  async getMetrics(device: Device): Promise<DockerContainer[]> {
    const isPresent = await this.checkDockerPresence(device)
    if (!isPresent) return []

    // Since SNMP can't easily list individual containers, we show the Engine itself
    // to confirm Auto-Discovery is working and the service is up.
    return [
      {
        id: 'docker-daemon',
        name: 'Docker Engine',
        image: 'Internal',
        state: 'running',
        status: 'Detected via SNMP Process List',
        cpu_percent: null,
        memory_usage: null,
        memory_percent: null,
        network_rx: null,
        network_tx: null,
        created_at: null,
        ports: null,
        internal_ip: null,
        subnet: null,
        gateway: null,
      },
    ]
  }

  async startContainer(_device: Device, _containerId: string): Promise<boolean> {
    return false
  }

  async stopContainer(_device: Device, _containerId: string): Promise<boolean> {
    return false
  }

  async restartContainer(_device: Device, _containerId: string): Promise<boolean> {
    return false
  }

  async getLogs(_device: Device, _containerId: string): Promise<string> {
    return 'Logs are not supported via SNMP protocol.'
  }

  async checkDockerPresence(device: Device): Promise<boolean> {
    try {
      const snmp = await app.container.make(SnmpService)

      // 1. First Signal: Process names (hrSWRunName)
      // This is the cleanest detection but often missing on locked-down hosts.
      const processNames = await snmp.walk(device, STANDARD_OIDS.hrSWRunName).catch(() => [])

      if (processNames && processNames.length > 0) {
        const foundProcess = processNames.some((name) => {
          const lower = String(name).toLowerCase()
          return (
            lower === 'dockerd' ||
            lower === 'docker' ||
            lower.includes('docker-proxy') ||
            lower.includes('docker desktop') ||
            lower.includes('com.docker.backend')
          )
        })
        if (foundProcess) return true
      }

      // 2. Second Signal (Fallback): Network interfaces (ifDescr)
      // If we see 'docker0' or similar bridge interfaces, Docker Engine is almost certainly present.
      const interfaces = await snmp.walk(device, STANDARD_OIDS.ifDescr).catch(() => [])
      if (interfaces && interfaces.length > 0) {
        const foundInterface = interfaces.some((desc) => {
          const lower = String(desc).toLowerCase()
          return lower === 'docker0' || lower.startsWith('br-')
        })
        if (foundInterface) return true
      }

      return false
    } catch (e: any) {
      logger.debug(`SNMP Docker availability check failed for device ${device.id}: ${e.message}`)
      return false
    }
  }
}

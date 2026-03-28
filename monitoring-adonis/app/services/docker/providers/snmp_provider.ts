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
    return [{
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
    }]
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

  async checkDockerPresence(device: Device): Promise<boolean> {
    try {
      const snmp = await app.container.make(SnmpService)
      // Walk the process name table (hrSWRunName)
      const processNames = await snmp.walk(device, STANDARD_OIDS.hrSWRunName)
      
      if (!processNames || !Array.isArray(processNames)) return false
 
      // Look for Docker daemon
      return processNames.some(name => {
        const lower = String(name).toLowerCase()
        return lower === 'dockerd' || lower === 'docker' || lower.includes('docker-proxy')
      })
    } catch (e: any) {
      logger.debug(`SNMP Docker availability check failed for device ${device.id}: ${e.message}`)
      return false
    }
  }
}

import Device from '#models/device'
import { IDockerProvider, DockerContainer } from '../docker_provider.js'
import WinrmService from '#services/winrm_service'
import logger from '@adonisjs/core/services/logger'

export class WinRMDockerProvider implements IDockerProvider {
  private cache = new Map<number, { data: DockerContainer[]; timestamp: number }>()
  private cacheTTL = 10000 // 10 seconds cache as requested by user

  supports(device: Device): boolean {
    return device.connection_type === 'winrm'
  }

  async getMetrics(device: Device): Promise<DockerContainer[]> {
    const now = Date.now()
    const cached = this.cache.get(device.id)

    if (cached && now - cached.timestamp < this.cacheTTL) {
      return cached.data
    }

    const winrm = new WinrmService()
    
    try {
      // 1. Get all containers (running + stopped)
      const dockerCmd = 'if (Get-Command docker -ErrorAction SilentlyContinue) { docker ps -a --format "{{json .}}" } else { & "${env:ProgramFiles}\Docker\Docker\resources\bin\docker.exe" ps -a --format "{{json .}}" }'
      const psOutput = await winrm.executeForensicQuery(device, dockerCmd)
      
      if (!psOutput || typeof psOutput !== 'string') return []
      
      const containers: DockerContainer[] = psOutput.split('\n')
        .map(l => l.trim())
        .filter(l => l.startsWith('{')) // Only parse lines that look like JSON
        .map(line => {
          try {
            const data = JSON.parse(line)
            return {
              id: data.ID,
              name: data.Names || '',
              image: data.Image || '',
              state: data.State || 'unknown',
              status: data.Status || '',
              cpu_percent: null,
              memory_usage: null,
              memory_percent: null,
              network_rx: null,
              network_tx: null,
            }
          } catch { return null }
        }).filter(Boolean) as DockerContainer[]

      // 2. Supplement with stats for running ones
      const statsCmd = 'if (Get-Command docker -ErrorAction SilentlyContinue) { docker stats --no-stream --format "{{json .}}" } else { & "${env:ProgramFiles}\Docker\Docker\resources\bin\docker.exe" stats --no-stream --format "{{json .}}" }'
      const statsOutput = await winrm.executeForensicQuery(device, statsCmd)
      if (statsOutput && typeof statsOutput === 'string') {
        const statsLines = statsOutput.split('\n').map(l => l.trim()).filter(l => l.startsWith('{'))
        const statsMap = new Map<string, any>()
        
        for (const line of statsLines) {
          try {
            const s = JSON.parse(line)
            statsMap.set(s.ID, s)
          } catch {}
        }

        // Merge stats into the containers list
        for (const c of containers) {
          const s = statsMap.get(c.id)
          if (s) {
            c.cpu_percent = this.parsePercent(s.CPUPerc)
            c.memory_usage = s.MemUsage || null
            c.memory_percent = this.parsePercent(s.MemPerc)
            c.network_rx = this.parseNetwork(s.NetIO, 0)
            c.network_tx = this.parseNetwork(s.NetIO, 1)
          }
        }
      }

      this.cache.set(device.id, { data: containers, timestamp: now })
      return containers
    } catch (error) {
       logger.error(`WinRM Docker metrics failed for ${device.id}: ${error.message}`)
       return []
    }
  }

  private parsePercent(val: string | undefined): number | null {
    if (!val) return null
    const parsed = parseFloat(val.replace('%', ''))
    return isNaN(parsed) ? null : parsed
  }

  private parseNetwork(val: string | undefined, index: number): number | null {
    if (!val) return null
    // "1.23kB / 2.34kB"
    const parts = val.split('/')
    if (parts.length < 2) return null
    const part = parts[index].trim()
    const num = parseFloat(part.replace(/[a-zA-Z]/g, ''))
    return isNaN(num) ? null : num
  }

  async startContainer(device: Device, containerId: string): Promise<boolean> {
    const winrm = new WinrmService()
    const output = await winrm.executeForensicQuery(device, `docker start ${containerId}`)
    if (typeof output === 'string' && (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))) {
      logger.error(`WinRM Docker start failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async stopContainer(device: Device, containerId: string): Promise<boolean> {
    const winrm = new WinrmService()
    const output = await winrm.executeForensicQuery(device, `docker stop ${containerId}`)
    if (typeof output === 'string' && (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))) {
      logger.error(`WinRM Docker stop failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async restartContainer(device: Device, containerId: string): Promise<boolean> {
    const winrm = new WinrmService()
    const output = await winrm.executeForensicQuery(device, `docker restart ${containerId}`)
    if (typeof output === 'string' && (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))) {
      logger.error(`WinRM Docker restart failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async checkDockerPresence(device: Device): Promise<boolean> {
    const winrm = new WinrmService()
    try {
      // 1. Check if Service is running
      const serviceCmd = 'Get-Service *docker* | Where-Object { $_.Status -eq "Running" } | Select-Object -ExpandProperty Name'
      const serviceOutput = (await winrm.executeForensicQuery(device, serviceCmd)) as string
      const serviceRunning = !!serviceOutput && serviceOutput.toLowerCase().includes('docker')
      
      if (!serviceRunning) return false

      // 2. Check if CLI is available
      const cliCmd = 'if (Get-Command docker -ErrorAction SilentlyContinue) { docker --version } else { & "${env:ProgramFiles}\Docker\Docker\resources\bin\docker.exe" --version }'
      const cliOutput = (await winrm.executeForensicQuery(device, cliCmd)) as string
      return !!cliOutput && cliOutput.toLowerCase().includes('docker version')
    } catch {
      return false
    }
  }
}

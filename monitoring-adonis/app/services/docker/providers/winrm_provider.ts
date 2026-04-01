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
      const dockerFindCmd = `
        $ErrorActionPreference = 'Stop';
        $DockerPath = (Get-Command docker -ErrorAction SilentlyContinue).Source;
        if (!$DockerPath) {
          $Paths = @(
            "$env:ProgramFiles\\Docker\\Docker\\resources\\bin\\docker.exe",
            "$env:ProgramData\\docker\\bin\\docker.exe",
            "$env:SystemRoot\\System32\\docker.exe"
          );
          foreach ($p in $Paths) { if (Test-Path $p) { $DockerPath = $p; break } }
        }
        if (!$DockerPath) { throw 'Docker CLI not found in PATH or standard locations' }
        & $DockerPath ps -a --format "{{json .}}"
      `.trim()

      let psOutput: any
      try {
        psOutput = await winrm.executeForensicQuery(device, dockerFindCmd)
      } catch (e: any) {
        psOutput = { error: e.message }
      }

      if (!psOutput || psOutput.error) {
        return [{
          id: 'docker-error',
          name: 'Docker Engine Error',
          image: 'Diagnostics',
          state: 'error',
          status: psOutput?.error || 'Unknown WinRM Error or Timeout',
          cpu_percent: null,
          memory_usage: null,
          memory_percent: null,
          network_rx: null,
          network_tx: null,
          created_at: null
        }]
      }

      let containersRaw: any[] = []
      if (typeof psOutput === 'string') {
        containersRaw = psOutput.split('\n')
          .map(l => l.trim())
          .filter(l => l.startsWith('{'))
          .map(line => {
            try { return JSON.parse(line) } catch { return null }
          }).filter(Boolean)
      } else if (Array.isArray(psOutput)) {
        containersRaw = psOutput
      } else if (psOutput && typeof psOutput === 'object') {
        containersRaw = [psOutput]
      }

      const containers: DockerContainer[] = containersRaw.map(data => {
        return {
          id: data.ID || data.id || 'unknown',
          name: data.Names || data.names || '',
          image: data.Image || data.image || '',
          state: data.State || data.state || 'unknown',
          status: data.Status || data.status || '',
          cpu_percent: null,
          memory_usage: null,
          memory_percent: null,
          network_rx: null,
          network_tx: null,
          created_at: data.CreatedAt || data.created_at || null,
        }
      })

      // 2. Supplement with stats for running ones
      const statsCmd = 'if (Get-Command docker -ErrorAction SilentlyContinue) { docker stats --no-stream --format "{{json .}}" } else { & "${env:ProgramFiles}\\Docker\\Docker\\resources\\bin\\docker.exe" stats --no-stream --format "{{json .}}" }'
      const statsOutput = await winrm.executeForensicQuery(device, statsCmd)
      const statsMap = new Map<string, any>()
      
      if (statsOutput) {
        let statsRaw: any[] = []
        if (typeof statsOutput === 'string') {
          statsRaw = statsOutput.split('\n')
            .map(l => l.trim())
            .filter(l => l.startsWith('{'))
            .map(line => { try { return JSON.parse(line) } catch { return null } })
            .filter(Boolean)
        } else if (Array.isArray(statsOutput)) {
          statsRaw = statsOutput
        } else if (typeof statsOutput === 'object') {
          statsRaw = [statsOutput]
        }

        for (const s of statsRaw) {
          const id = s.ID || s.id || s.Container || s.container
          if (id) statsMap.set(id, s)
        }
      }

      if (statsMap.size > 0) {
        // Merge stats into the containers list
        for (const c of containers) {
          const s = statsMap.get(c.id)
          if (s) {
            c.cpu_percent = this.parsePercent(s.CPUPerc || s.cpuperc)
            c.memory_usage = s.MemUsage || s.memusage || null
            c.memory_percent = this.parsePercent(s.MemPerc || s.memperc)
            c.network_rx = this.parseNetwork(s.NetIO || s.netio, 0)
            c.network_tx = this.parseNetwork(s.NetIO || s.netio, 1)
          }
        }
      }

      this.cache.set(device.id, { data: containers, timestamp: now })
      return containers
    } catch (error: any) {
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
      // 1. Try checking the CLI directly with path search
      const cliFindCmd = `
        $DockerPath = (Get-Command docker -ErrorAction SilentlyContinue).Source;
        if (!$DockerPath) {
          $Paths = @(
            "$env:ProgramFiles\\Docker\\Docker\\resources\\bin\\docker.exe",
            "$env:ProgramData\\docker\\bin\\docker.exe",
            "$env:SystemRoot\\System32\\docker.exe"
          );
          foreach ($p in $Paths) { if (Test-Path $p) { $DockerPath = $p; break } }
        }
        if ($DockerPath) { & $DockerPath --version }
      `.trim()
      const cliOutput = (await winrm.executeForensicQuery(device, cliFindCmd))
      
      if (cliOutput) {
        const outputStr = Array.isArray(cliOutput) ? cliOutput.join(' ') : String(cliOutput)
        if (outputStr.toLowerCase().includes('docker version')) return true
      }

      // 2. Fallback: Check if common Docker services are running
      const serviceCmd = 'Get-Service *docker* | Where-Object { $_.Status -eq "Running" } | Select-Object -ExpandProperty Name'
      const serviceOutput = (await winrm.executeForensicQuery(device, serviceCmd))
      
      if (serviceOutput) {
         const outputStr = Array.isArray(serviceOutput) ? serviceOutput.join(' ') : String(serviceOutput)
         return outputStr.toLowerCase().includes('docker')
      }
      
      return false
    } catch {
      return false
    }
  }
}

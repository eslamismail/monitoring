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
      const dockerFindCmd =
        `$d=Get-Command docker -ErrorAction SilentlyContinue; if($d){$p=$d.Source}else{$p='C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'}; if(Test-Path $p){& $p ps -a --format '{{json .}}'}else{throw "Docker CLI NOT found!"}`.trim()

      let psOutput: any
      try {
        psOutput = await winrm.executeForensicQuery(device, dockerFindCmd)
      } catch (e: any) {
        psOutput = { error: e.message }
      }

      if (!psOutput || psOutput.error) {
        return [
          {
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
            created_at: null,
            ports: null,
            internal_ip: null,
            subnet: null,
            gateway: null,
          },
        ]
      }

      // 1. Cleanse string of null bytes/binary noise that kill JSON.parse
      if (typeof psOutput === 'string') {
        psOutput = psOutput
          .replace(/\0/g, '')
          .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g, '')
      }

      let containersRaw: any[] = []
      if (typeof psOutput === 'string') {
        containersRaw = psOutput
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.startsWith('{'))
      } else if (Array.isArray(psOutput)) {
        containersRaw = psOutput
      } else if (psOutput && typeof psOutput === 'object') {
        containersRaw = [psOutput]
      }

      const containers: DockerContainer[] = containersRaw
        .map((item) => {
          let data = item
          if (typeof item === 'string' && item.trim().startsWith('{')) {
            try {
              data = JSON.parse(item)
            } catch (jsonErr: any) {
              logger.error(
                `WinRM JSON parse error on line: ${item.substring(0, 50)}... -> ${jsonErr.message}`
              )
              return null
            }
          }
          if (!data || typeof data !== 'object') return null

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
            created_at: this.cleanDate(data.CreatedAt || data.created_at || null),
            ports: data.Ports || data.ports || null,
            internal_ip: null,
            subnet: null,
            gateway: null,
          }
        })
        .filter(Boolean) as DockerContainer[]

      // 2. Supplement with stats for running ones
      const statsCmd =
        `$d=Get-Command docker -ErrorAction SilentlyContinue; if($d){$p=$d.Source}else{$p='C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'}; if(Test-Path $p){& $p stats --no-stream --format '{{json .}}'}`.trim()
      let statsOutput = await winrm.executeForensicQuery(device, statsCmd)

      // Cleanse stats too
      if (typeof statsOutput === 'string') {
        statsOutput = statsOutput
          .replace(/\0/g, '')
          .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g, '')
      }

      const statsMap = new Map<string, any>()

      if (statsOutput) {
        let statsRaw: any[] = []
        if (typeof statsOutput === 'string') {
          statsRaw = statsOutput
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l.startsWith('{'))
        } else if (Array.isArray(statsOutput)) {
          statsRaw = statsOutput
        } else if (typeof statsOutput === 'object') {
          statsRaw = [statsOutput]
        }

        for (const item of statsRaw) {
          let s = item
          if (typeof item === 'string' && item.trim().startsWith('{')) {
            try {
              s = JSON.parse(item)
            } catch (jsonErr: any) {
              logger.error(`WinRM stats JSON parse error: ${jsonErr.message}`)
              continue
            }
          }
          if (!s || typeof s !== 'object') continue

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

      // 3. Get Network info (IP/Subnet/Gateway)
      const netCmd =
        `$d=Get-Command docker -ErrorAction SilentlyContinue; if($d){$p=$d.Source}else{$p='C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'}; if(Test-Path $p){$ids = & $p ps -aq; if($ids){& $p inspect --format '{{.ID}} {{range .NetworkSettings.Networks}}{{.IPAddress}}/{{.IPPrefixLen}}|{{.Gateway}} {{end}}' $ids}}`.trim()
      let netOutput = await winrm.executeForensicQuery(device, netCmd)

      if (typeof netOutput === 'string') {
        const lines = netOutput
          .replace(/\0/g, '')
          .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g, '')
          .split('\n')
          .filter((l) => l.trim())

        for (const line of lines) {
          const [fullId, ...networkPairs] = line.trim().split(' ')
          const shortId = fullId.substring(0, 12)
          const container = containers.find((c) => c.id === shortId || fullId.startsWith(c.id))

          if (container && networkPairs.length > 0) {
            const mainNet = networkPairs[0]
            if (mainNet && mainNet.includes('/')) {
              const [ipSubnet, gateway] = mainNet.split('|')
              const [ip, prefix] = ipSubnet.split('/')
              container.internal_ip = ip || null
              container.subnet = prefix ? `/${prefix}` : null
              container.gateway = gateway || null
            }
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

  private cleanDate(val: string | null): string | null {
    if (!val) return null
    // "2026-04-01 13:45:36 +0300 +03" -> "2026-04-01 13:45:36 +0300"
    return val.replace(/\s\+\d{2}$/, '').trim()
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
    if (
      typeof output === 'string' &&
      (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))
    ) {
      logger.error(`WinRM Docker start failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async stopContainer(device: Device, containerId: string): Promise<boolean> {
    const winrm = new WinrmService()
    const output = await winrm.executeForensicQuery(device, `docker stop ${containerId}`)
    if (
      typeof output === 'string' &&
      (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))
    ) {
      logger.error(`WinRM Docker stop failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async restartContainer(device: Device, containerId: string): Promise<boolean> {
    const winrm = new WinrmService()
    const output = await winrm.executeForensicQuery(device, `docker restart ${containerId}`)
    if (
      typeof output === 'string' &&
      (output.toLowerCase().includes('error') || output.toLowerCase().includes('failed'))
    ) {
      logger.error(`WinRM Docker restart failed for ${containerId}: ${output}`)
      return false
    }
    return true
  }

  async getLogs(device: Device, containerId: string): Promise<string> {
    const winrm = new WinrmService()
    // 100 lines tail for performance over WinRM
    const cmd =
      `$d=Get-Command docker -ErrorAction SilentlyContinue; if($d){$p=$d.Source}else{$p='C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'}; if(Test-Path $p){& $p logs --tail 100 ${containerId}}else{throw "Docker CLI NOT found!"}`.trim()

    try {
      const output = await winrm.executeForensicQuery(device, cmd)
      if (typeof output === 'string') {
        return output
          .replace(/\0/g, '')
          .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g, '')
      }
      return Array.isArray(output) ? output.join('\n') : String(output || '')
    } catch (e: any) {
      logger.error(`WinRM Docker logs failed for ${containerId}: ${e.message}`)
      return `Error fetching logs: ${e.message}`
    }
  }


  async checkDockerPresence(device: Device): Promise<boolean> {
    const winrm = new WinrmService()
    try {
      // 1. Try checking the CLI directly with path search
      const cliFindCmd =
        `$d=Get-Command docker -ErrorAction SilentlyContinue; if($d){$p=$d.Source}else{$p='C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'}; if(Test-Path $p){& $p --version}`.trim()
      const cliOutput = await winrm.executeForensicQuery(device, cliFindCmd)

      if (cliOutput) {
        const outputStr = Array.isArray(cliOutput) ? cliOutput.join(' ') : String(cliOutput)
        if (outputStr.toLowerCase().includes('docker version')) return true
      }

      // 2. Fallback: Check if common Docker services are running
      const serviceCmd =
        'Get-Service *docker* | Where-Object { $_.Status -eq "Running" } | Select-Object -ExpandProperty Name'
      const serviceOutput = await winrm.executeForensicQuery(device, serviceCmd)

      if (serviceOutput) {
        const outputStr = Array.isArray(serviceOutput)
          ? serviceOutput.join(' ')
          : String(serviceOutput)
        return outputStr.toLowerCase().includes('docker')
      }

      return false
    } catch {
      return false
    }
  }
}

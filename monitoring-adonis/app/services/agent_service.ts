import path from 'node:path'
import { fileURLToPath } from 'node:url'
import archiver from 'archiver'
import Device from '#models/device'
import got from 'got'
import FormData from 'form-data'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default class AgentService implements DeviceProtocolService {
  private static cache = new Map<number, { promise: Promise<any | null>; timestamp: number }>()
  private cacheTTL = 5000 // 5 seconds
  // private data: any = {}

  constructor() {
    // this.data = this.getAllMetrics()
  }

  createArchive(): archiver.Archiver {
    const projectRoot = path.resolve(__dirname, '..', '..')
    const agentDir = path.resolve(projectRoot, '..', 'monitoring-node-service')

    const archive = archiver('zip', { zlib: { level: 6 } })

    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        logger.warn(`[AgentService] Archiver warning: ${err.message}`)
      } else {
        logger.error(`[AgentService] Archiver error: ${err.message}`)
      }
    })

    archive.on('error', (err) => {
      logger.error(`[AgentService] Archiver archive error: ${err.message}`)
    })

    archive.directory(path.join(agentDir, 'dist/'), 'dist')
    archive.directory(path.join(agentDir, 'node_modules/'), 'node_modules')
    archive.file(path.join(agentDir, 'package.json'), { name: 'package.json' })
    archive.file(path.join(agentDir, 'package-lock.json'), { name: 'package-lock.json' })
    archive.file(path.join(agentDir, '.env.example'), { name: '.env.example' })

    archive.finalize()

    return archive
  }

  private getBaseUrl(device: Device): string {
    const protocol = device.agent_use_https ? 'https' : 'http'
    const port = device.agent_port || 3001
    return `${protocol}://${device.ip_address}:${port}`
  }

  private async request(device: Device, endpoint: string): Promise<any | null> {
    if (!device.agent_token) {
      logger.warn(`Device ${device.id} has no agent token configured`)
      return null
    }

    const url = `${this.getBaseUrl(device)}${endpoint}`
    const searchParams: Record<string, any> = {}

    if (device.db_monitor) {
      searchParams.db_monitor = 'true'
      searchParams.db_type = device.db_type
      searchParams.db_host = device.db_host
      searchParams.db_port = device.db_port
      searchParams.db_username = device.db_username
      searchParams.db_password = device.db_password
    } else {
      searchParams.db_monitor = 'false'
    }

    try {
      const response = await got(url, {
        headers: {
          'x-auth-token': device.agent_token,
        },
        searchParams,
        timeout: {
          request: 10000,
        },
        https: {
          rejectUnauthorized: false,
        },
      }).json<any>()

      return response
    } catch (error: any) {
      logger.error(`Agent request failed for device ${device.id} → ${endpoint}: ${error.message}`)
      return null
    }
  }

  private async getAllMetrics(device: Device, force: boolean = false): Promise<any | null> {
    const cached = AgentService.cache.get(device.id)

    // If we have a cached promise (either pending or resolved) and it's fresh, return it
    if (!force && cached && Date.now() - cached.timestamp < this.cacheTTL) {
      return cached.promise
    }

    // Create a new promise for the request
    const promise = this.request(device, '/all')

    // Cache the promise immediately so concurrent calls wait on the same promise
    AgentService.cache.set(device.id, {
      promise,
      timestamp: Date.now(),
    })

    try {
      const data = await promise
      // If the request failed, we might want to clear it from cache so the next call retries immediately
      if (!data) {
        AgentService.cache.delete(device.id)
      }
      return data
    } catch (error) {
      AgentService.cache.delete(device.id)
      throw error
    }
  }

  async getSystemInfo(device: Device, force: boolean = false): Promise<Record<string, any>> {
    const data = await this.getAllMetrics(device, force)
    let system = data?.systemInfo || data?.system

    if (!system) {
      system = await this.request(device, '/system')
    }

    if (!system) return {}

    return {
      sys_name: system.sysName ?? system.sysname ?? null,
      sys_descr: system.sysDescr ?? system.sysdescr ?? null,
      sys_location: system.sysLocation ?? system.syslocation ?? null,
      sys_contact: system.sysContact ?? system.syscontact ?? null,
      sys_up_time: system.sysUpTime ?? system.sysuptime ?? null,
      distro: system.distro ?? null,
      kernel: system.kernel ?? null,
      platform: system.platform ?? null,
      arch: system.arch ?? null,
    }
  }

  async getCpuLoad(device: Device, force: boolean = false): Promise<number | null> {
    const data = await this.getAllMetrics(device, force)
    let cpu = data?.cpu

    if (cpu === undefined) {
      cpu = await this.request(device, '/cpu')
    }

    if (typeof cpu === 'number') return cpu

    if (typeof cpu === 'object' && cpu?.currentLoad !== undefined) {
      const value = Number(cpu.currentLoad)
      return Number.isNaN(value) ? null : value
    }

    return null
  }

  async getMemoryUsage(
    device: Device,
    force: boolean = false
  ): Promise<{ value: number; unit: string; metadata: any } | null> {
    const data = await this.getAllMetrics(device, force)
    let memory = data?.memory

    if (!memory) {
      memory = await this.request(device, '/memory')
    }

    if (!memory) return null

    return {
      value: Number(memory.value) || 0,
      unit: memory.unit || '%',
      metadata: memory.metadata || {},
    }
  }

  async getDiskUsage(device: Device, force: boolean = false): Promise<any[]> {
    const data = await this.getAllMetrics(device, force)
    let disk = data?.disk

    if (!Array.isArray(disk)) {
      disk = await this.request(device, '/disk')
    }

    if (!Array.isArray(disk)) return []

    return disk.map((d: any) => ({
      identifier: d.identifier ?? null,
      value: Number(d.value) || 0,
      unit: d.unit || '%',
      metadata: d.metadata || {},
    }))
  }

  async getNetworkInterfaces(device: Device, force: boolean = false): Promise<any[]> {
    const data = await this.getAllMetrics(device, force)
    let network = data?.network

    if (!Array.isArray(network)) {
      network = await this.request(device, '/network')
    }

    if (!Array.isArray(network)) return []

    return network.map((iface: any) => ({
      name: iface.name ?? null,
      status: iface.operstate === 'up' ? 'up' : 'down',
      in_octets: Number(iface.in_octets) || 0,
      out_octets: Number(iface.out_octets) || 0,
    }))
  }

  /** Safely convert value to number (ports/counts) */
  private toSafeNumber(value: unknown): number {
    if (value === null || value === undefined || value === '' || value === '*') return 0
    const num = Number(value)
    return Number.isNaN(num) ? 0 : num
  }

  async getNetworkConnections(device: Device, force: boolean = false): Promise<any[]> {
    const data = await this.getAllMetrics(device, force)
    let connections = data?.connections

    if (!Array.isArray(connections)) {
      connections = await this.request(device, '/connections')
    }

    if (!Array.isArray(connections)) return []

    return connections.map((c: any) => ({
      local_address: c.local_address || '',
      local_port: Number(c.local_port) || 0,
      remote_address: c.remote_address || '',
      remote_port: Number(c.remote_port) || 0,
      state: c.state || 'ESTABLISHED',
      protocol: c.protocol || 'tcp',
    }))
  }

  async getUptime(device: Device, force: boolean = false): Promise<number | null> {
    const data = await this.getAllMetrics(device, force)
    let system = data?.systemInfo || data?.system

    if (!system) {
      system = await this.request(device, '/system')
    }

    if (!system?.sysUpTime && !system?.sysuptime) return null

    const value = Number(system.sysUpTime ?? system.sysuptime)
    return Number.isNaN(value) ? null : value
  }

  async getActiveUsers(device: Device, force: boolean = false): Promise<any[] | null> {
    const data = await this.getAllMetrics(device, force)
    let users = data?.activeUsers

    if (users === undefined) {
      users = await this.request(device, '/users')
    }

    if (Array.isArray(users)) {
      return users.map((u: any) => ({
        ip: typeof u === 'string' ? u : (u.ip ?? u.ip_address ?? u.address ?? 'unknown'),
        local_port: this.toSafeNumber(u.local_port ?? u.localPort),
        remote_port: this.toSafeNumber(u.remote_port ?? u.remotePort ?? u.peerPort),
        protocol: u.protocol ?? 'tcp',
        state: u.state ?? 'ESTABLISHED',
        process_name: u.process_name ?? u.processName ?? u.process ?? null,
      }))
    }

    return null
  }

  async executeCustomQuery(device: Device, query: string): Promise<number | null> {
    if (!device.agent_token) {
      logger.warn(`Device ${device.id} has no agent token configured`)
      return null
    }

    const url = `${this.getBaseUrl(device)}/execute`

    try {
      const response = await got
        .post(url, {
          headers: {
            'x-auth-token': device.agent_token,
          },
          json: {
            command: query,
          },
          timeout: {
            request: 10000,
          },
          https: {
            rejectUnauthorized: false,
          },
        })
        .json<any>()

      if (response?.result !== undefined) {
        const value = Number.parseFloat(response.result)
        return Number.isNaN(value) ? null : value
      }

      return null
    } catch (error: any) {
      logger.error(`Agent execute failed for device ${device.id}: ${error.message}`)
      return null
    }
  }

  async getProcesses(device: Device, _force: boolean = false): Promise<any[]> {
    const data = await this.request(device, '/processes')

    if (!Array.isArray(data)) return []

    return data.map((p: any) => ({
      pid: p.pid ?? null,
      name: p.name ?? null,
      cpu_percent: Number(p.cpu_percent) || 0,
      memory: p.memory ?? null,
      status: p.status ?? null,
      user: p.user ?? null,
    }))
  }

  private identifyOs(
    distro: string | null,
    kernel: string | null
  ): { os_name: string | null; os_version: string | null } {
    if (!distro) return { os_name: null, os_version: null }

    const desc = distro.toLowerCase()
    let os_name: string | null = null
    let os_version: string | null = kernel

    if (desc.includes('windows')) {
      os_name = 'Windows'
      if (desc.includes('10')) os_version = '10'
      else if (desc.includes('11')) os_version = '11'
      else if (desc.includes('server')) os_name = 'Windows Server'
    } else if (desc.includes('linux') || desc.includes('ubuntu') || desc.includes('debian')) {
      os_name = 'Linux'
      if (desc.includes('ubuntu')) os_name = 'Ubuntu'
      else if (desc.includes('debian')) os_name = 'Debian'
      else if (desc.includes('centos')) os_name = 'CentOS'
      else if (desc.includes('red hat')) os_name = 'Red Hat'
    }

    return { os_name, os_version }
  }

  public async updateAgent(device: Device, zipBuffer: Buffer): Promise<any> {
    if (!device.agent_token) {
      logger.warn(`Device ${device.id} has no agent token configured`)
      throw new Error('Agent token not configured')
    }

    const url = `${this.getBaseUrl(device)}/update`

    try {
      const form = new FormData()
      form.append('update', zipBuffer, {
        filename: 'update.zip',
        contentType: 'application/zip',
      })

      const response = await got
        .post(url, {
          headers: {
            'x-auth-token': device.agent_token,
            ...form.getHeaders(),
          },
          body: form,
          https: {
            rejectUnauthorized: false,
          },
        })
        .json<any>()

      return response
    } catch (error: any) {
      logger.error(`Agent update failed for device ${device.id}: ${error.message}`)
      throw error
    }
  }

  async getLogs(device: Device): Promise<any[]> {
    const data = await this.request(device, '/logs')

    if (!Array.isArray(data)) return []

    return data.map((log: any) => ({
      message: log.message || '',
      level_display_name: log.level_display_name || 'Info',
      time_created: log.time_created || new Date().toISOString(),
    }))
  }

  async getDeviceSpecs(device: Device, force: boolean = false) {
    const data = await this.getAllMetrics(device, force)
    if (!data) return null

    const cpu = data.cpu
    const memory = data.memory
    const disks = data.disk
    const system = data.systemInfo || data.system

    let storageTotalGb = 0
    if (Array.isArray(disks)) {
      const totalKb = disks.reduce((sum: number, d: any) => sum + (d.metadata?.total_kb || 0), 0)
      storageTotalGb = Math.round((totalKb / 1024 / 1024) * 100) / 100
    }

    const { os_name, os_version } = this.identifyOs(system?.distro || null, system?.kernel || null)

    return {
      cpu_cores: cpu?.cores || null,
      cpucores: cpu?.cores || null,
      ram_total_gb: memory?.metadata?.total_kb
        ? Math.round((memory.metadata.total_kb / 1024 / 1024) * 100) / 100
        : null,
      ramtotalgb: memory?.metadata?.total_kb
        ? Math.round((memory.metadata.total_kb / 1024 / 1024) * 100) / 100
        : null,
      storage_total_gb: storageTotalGb || null,
      storagetotalgb: storageTotalGb || null,
      os_name: os_name || system?.distro || null,
      osname: os_name || system?.distro || null,
      os_version: os_version || system?.kernel || null,
      osversion: os_version || system?.kernel || null,
    }
  }

  async getDatabaseMetrics(device: Device, force: boolean = false): Promise<any[] | null> {
    const data = await this.getAllMetrics(device, force)
    let database = data?.database

    if (database === undefined) {
      database = await this.request(device, '/database')
    }

    if (Array.isArray(database)) {
      return database.map((db: any) => ({
        identifier: db.identifier ?? 'mysql',
        value: Number(db.value) || 0,
        unit: db.unit || '',
        metadata: db.metadata || {},
      }))
    }

    return null
  }
}

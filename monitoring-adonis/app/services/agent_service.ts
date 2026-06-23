import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { execSync } from 'node:child_process'
import archiver from 'archiver'
import Device from '#models/device'
import DeviceDatabase from '#models/device_database'
import got from 'got'
import FormData from 'form-data'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default class AgentService implements DeviceProtocolService {
  // private data: any = {}

  constructor() {
    // this.data = this.getAllMetrics()
  }

  createArchive(): archiver.Archiver {
    const projectRoot = path.resolve(__dirname, '..', '..')
    const agentDir = path.resolve(projectRoot, '..', 'monitoring-node-service')

    // Run build before creating archive to ensure we pack the latest code
    try {
      logger.info('[AgentService] Running build for node agent...')
      execSync('npm run build', { cwd: agentDir, stdio: 'ignore' })
      logger.info('[AgentService] Node agent build completed.')
    } catch (err: any) {
      logger.error(`[AgentService] Failed to build node agent: ${err.message}`)
    }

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
    if (fs.existsSync(path.join(agentDir, 'src'))) {
      archive.directory(path.join(agentDir, 'src/'), 'src')
    }
    archive.file(path.join(agentDir, 'package.json'), { name: 'package.json' })
    archive.file(path.join(agentDir, '.env.example'), { name: '.env.example' })

    archive.finalize()

    return archive
  }

  private getBaseUrl(device: Device): string {
    const protocol = device.agent_use_https ? 'https' : 'http'
    const port = device.agent_port || 3001
    return `${protocol}://${device.ip_address}:${port}`
  }

  public async request(device: Device, endpoint: string): Promise<any | null> {
    if (!device.agent_token) {
      logger.warn(`Device ${device.id} has no agent token configured`)
      return null
    }

    const url = `${this.getBaseUrl(device)}${endpoint}`

    // We no longer send DB credentials in general requests like /all or /system
    // This keeps the URLs clean and prevents accidental credential exposure
    const data: Record<string, any> = {
      db_monitor: device.db_monitor ? 'true' : 'false',
    }

    try {
      // Use POST only for the /database endpoint which actually needs to process potential config overrides
      const usePost = endpoint === '/database'

      const response = await got(url, {
        method: usePost ? 'POST' : 'GET',
        headers: {
          'x-auth-token': device.agent_token!,
        },
        [usePost ? 'json' : 'searchParams']: data,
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

  async getSystemInfo(device: Device, force: boolean = false): Promise<Record<string, any>> {
    const system = await this.request(device, `/system${force ? '?force=true' : ''}`)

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

  async getCpuLoad(device: Device, _force: boolean = false): Promise<number | null> {
    const cpu = await this.request(device, '/cpu')

    if (typeof cpu === 'number') return cpu

    if (typeof cpu === 'object' && cpu?.currentLoad !== undefined) {
      const value = Number(cpu.currentLoad)
      return Number.isNaN(value) ? null : value
    }

    return null
  }

  async getMemoryUsage(
    device: Device,
    _force: boolean = false
  ): Promise<{ value: number; unit: string; metadata: any } | null> {
    const memory = await this.request(device, '/memory')

    if (!memory) return null

    return {
      value: Number(memory.value) || 0,
      unit: memory.unit || '%',
      metadata: memory.metadata || {},
    }
  }

  async getDiskUsage(device: Device, _force: boolean = false): Promise<any[]> {
    const disk = await this.request(device, '/disk')

    if (!Array.isArray(disk)) return []

    return disk.map((d: any) => ({
      identifier: d.identifier ?? null,
      value: Number(d.value) || 0,
      unit: d.unit || '%',
      metadata: d.metadata || {},
    }))
  }

  async getNetworkInterfaces(device: Device, _force: boolean = false): Promise<any[]> {
    const network = await this.request(device, '/network')

    if (!Array.isArray(network)) return []

    return network.map((iface: any) => ({
      name: iface.name ?? null,
      status: iface.status === 'up' ? 'up' : 'down',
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

  async getNetworkConnections(device: Device, _force: boolean = false): Promise<any[]> {
    const connections = await this.request(device, '/connections')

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

  async getUptime(device: Device, _force: boolean = false): Promise<number | null> {
    const system = await this.request(device, '/system')

    if (!system?.sysUpTime && !system?.sysuptime) return null

    const value = Number(system.sysUpTime ?? system.sysuptime)
    return Number.isNaN(value) ? null : value
  }

  async getActiveUsers(device: Device, _force: boolean = false): Promise<any[] | null> {
    const users = await this.request(device, '/users')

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
            'x-auth-token': device.agent_token!,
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

  /**
   * Fetch security/authentication logs from the agent.
   * Returns empty array if the agent doesn't support this endpoint yet.
   */
  async getSecurityLogs(device: Device): Promise<any[]> {
    try {
      const data = await this.request(device, '/security-logs')
      if (Array.isArray(data)) {
        return data.map((log: any) => ({
          time_created: log.time_created || log.TimeCreated || new Date().toISOString(),
          id: log.id || log.Id || 0,
          level_display_name: log.level_display_name || log.LevelDisplayName || 'Info',
          message: log.message || log.Message || '',
        }))
      }
      // Agent may return { data: [...] } format
      if (data?.data && Array.isArray(data.data)) {
        return data.data
      }
      return []
    } catch {
      return []
    }
  }

  /**
   * Fetch command history (bash/powershell) from the agent.
   * Returns empty array if the agent doesn't support this endpoint yet.
   */
  async getCommandHistory(device: Device): Promise<any[]> {
    try {
      const data = await this.request(device, '/command-history')
      if (Array.isArray(data)) {
        return data.map((entry: any) => ({
          user: entry.user || 'unknown',
          command: entry.command || entry.cmd || '',
        }))
      }
      if (data?.data && Array.isArray(data.data)) {
        return data.data
      }
      return []
    } catch {
      return []
    }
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
            'x-auth-token': device.agent_token!,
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

  async getLogs(
    device: Device,
    page: number = 1,
    limit: number = 50,
    search: string = ''
  ): Promise<any> {
    // Fetch a large batch from the agent (agents may not support search param)
    const batchSize = 500
    const data = await this.request(device, `/logs?page=1&limit=${batchSize}`)

    if (!data || !data.data) {
      return {
        data: [],
        meta: { total: 0, current_page: page, per_page: limit, last_page: 1 },
      }
    }

    let logs = data.data.map((log: any) => ({
      message: log.message || '',
      level_display_name: log.level_display_name || 'Info',
      time_created: log.time_created || new Date().toISOString(),
    }))

    // Filter by search in the backend
    if (search) {
      const lowerSearch = search.toLowerCase()
      logs = logs.filter((log: any) => (log.message || '').toLowerCase().includes(lowerSearch))
    }

    // Paginate the filtered results
    const total = logs.length
    const offset = (page - 1) * limit
    const paginatedLogs = logs.slice(offset, offset + limit)

    return {
      data: paginatedLogs,
      meta: {
        total,
        per_page: limit,
        current_page: page,
        last_page: Math.ceil(total / limit) || 1,
      },
    }
  }

  async getDeviceSpecs(device: Device, force: boolean = false) {
    const [cpu, memory, disks, system] = await Promise.all([
      this.request(device, `/cpu${force ? '?force=true' : ''}`),
      this.request(device, `/memory${force ? '?force=true' : ''}`),
      this.request(device, `/disk${force ? '?force=true' : ''}`),
      this.request(device, `/system${force ? '?force=true' : ''}`),
    ])

    if (!cpu && !memory && !disks && !system) return null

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

  async getDatabaseMetricsForConfig(
    device: Device,
    dbConfig: DeviceDatabase,
    _force?: boolean
  ): Promise<any[] | null> {
    // Support MySQL, MariaDB and MSSQL
    if (
      dbConfig.db_type !== 'mysql' &&
      dbConfig.db_type !== 'mariadb' &&
      dbConfig.db_type !== 'mssql'
    ) {
      return null
    }

    if (!device.agent_token) {
      logger.warn(`Device ${device.id} has no agent token configured`)
      return null
    }

    const url = `${this.getBaseUrl(device)}/database`

    const data: Record<string, any> = {
      db_monitor: 'true',
      db_type: dbConfig.db_type,
      db_host: dbConfig.db_host || '127.0.0.1',
      db_port: dbConfig.db_port || (dbConfig.db_type === 'mssql' ? 1433 : 3306),
      db_username: dbConfig.db_username || '',
      db_password: dbConfig.db_password || '',
    }

    try {
      const response = await got
        .post(url, {
          headers: {
            'x-auth-token': device.agent_token!,
          },
          json: data,
          timeout: {
            request: 10000,
          },
          https: {
            rejectUnauthorized: false,
          },
        })
        .json<any>()

      if (Array.isArray(response)) {
        return response.map((db: any) => ({
          identifier: db.identifier ?? (dbConfig.db_type === 'mssql' ? 'mssql' : 'mysql'),
          value: Number(db.value) || 0,
          unit: db.unit || '',
          metadata: db.metadata || {},
        }))
      }

      return null
    } catch (error: any) {
      logger.error(
        `Agent DB metrics request failed for device ${device.id} config "${dbConfig.label}": ${error.message}`
      )
      return null
    }
  }

  /**
   * Returns the RAW response from the agent's /database endpoint for a specific database config.
   */
  async getRawDatabaseMetricsForConfig(device: Device, dbConfig: DeviceDatabase): Promise<any> {
    if (!device.agent_token) return { error: 'No agent token' }

    const url = `${this.getBaseUrl(device)}/database`
    const data = {
      db_monitor: 'true',
      db_type: dbConfig.db_type,
      db_host: dbConfig.db_host || '127.0.0.1',
      db_port: dbConfig.db_port || (dbConfig.db_type === 'mssql' ? 1433 : 3306),
      db_username: dbConfig.db_username || '',
      db_password: dbConfig.db_password || '',
    }

    try {
      const response = await got
        .post(url, {
          headers: {
            'x-auth-token': device.agent_token!,
          },
          json: data,
          timeout: {
            request: 15000,
          },
          https: {
            rejectUnauthorized: false,
          },
        })
        .json<any>()

      return response
    } catch (error: any) {
      return {
        error: error.message,
        response: error.response?.body,
        status: error.response?.statusCode,
      }
    }
  }

  async runSpeedTest(device: Device): Promise<any> {
    if (!device.agent_token) {
      throw new Error('Agent token not configured')
    }

    const baseUrl = this.getBaseUrl(device)
    const headers = { 'x-auth-token': device.agent_token! }

    let latency: number | null | string = null
    let downloadMbps: number | null | string = null
    let uploadMbps: number | null | string = null

    // Ping
    try {
      const pings: number[] = []
      for (let i = 0; i < 3; i++) {
        const start = performance.now()
        await got.get(`${baseUrl}/speedtest/ping`, {
          headers,
          timeout: { request: 5000 },
          https: { rejectUnauthorized: false },
        })
        pings.push(performance.now() - start)
      }
      latency = Math.round(pings.reduce((a, b) => a + b, 0) / pings.length)
    } catch (err: any) {
      logger.error('Ping failed: ' + err.message)
      latency = 'Err'
    }

    // Download
    try {
      const size = 10485760 // 10MB
      const start = performance.now()
      await got.get(`${baseUrl}/speedtest/download?size=${size}`, {
        headers,
        responseType: 'buffer',
        timeout: { request: 15000 },
        https: { rejectUnauthorized: false },
      })
      const end = performance.now()
      const durationSec = (end - start) / 1000
      const bits = size * 8
      downloadMbps = (bits / durationSec / 1000000).toFixed(2)
    } catch (err: any) {
      logger.error('Download failed: ' + err.message)
      downloadMbps = 'Err'
    }

    // Upload
    try {
      const size = 5242880 // 5MB
      const buffer = Buffer.alloc(size)
      const start = performance.now()
      await got.post(`${baseUrl}/speedtest/upload`, {
        headers,
        body: buffer,
        timeout: { request: 15000 },
        https: { rejectUnauthorized: false },
      })
      const end = performance.now()
      const durationSec = (end - start) / 1000
      const bits = size * 8
      uploadMbps = (bits / durationSec / 1000000).toFixed(2)
    } catch (err: any) {
      logger.error('Upload failed: ' + err.message)
      uploadMbps = 'Err'
    }

    return { latency, downloadMbps, uploadMbps }
  }
}

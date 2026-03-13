import snmp from 'net-snmp'
import Device from '#models/device'
import { STANDARD_OIDS } from '#models/metric'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService, DeviceSpecs } from '#services/collectors/collector_interface'

export default class SnmpService implements DeviceProtocolService {
  /**
   * Session pool — reuses SNMP sessions within a 30-second window.
   * Keyed by device ID. Dramatically reduces UDP churn when polling
   * 100+ devices concurrently (each device fires ~6 collectors).
   */
  private sessionPool = new Map<number, { session: any; lastUsed: number }>()
  private readonly SESSION_TTL_MS = 30_000 // 30 seconds

  private cpuHistory = new Map<number, Map<number, { cpuTime: number; timestamp: number }>>()
  private netHistory = new Map<number, Map<string, { rx: number; tx: number; timestamp: number }>>()

  constructor() {
    // Periodic sweep: close sessions that haven't been used in > TTL
    setInterval(() => this.sweepStaleSessions(), 60_000)
  }

  /** Close all sessions that have exceeded their TTL. */
  private sweepStaleSessions(): void {
    const now = Date.now()
    for (const [deviceId, entry] of this.sessionPool) {
      if (now - entry.lastUsed > this.SESSION_TTL_MS) {
        this.closeSession(entry.session)
        this.sessionPool.delete(deviceId)
      }
    }
  }

  /**
   * Get or create a pooled session for the device.
   * Sessions are reused within the TTL window to avoid
   * creating 5+ UDP sockets per device per polling cycle.
   */
  private getSession(device: Device): any {
    const cached = this.sessionPool.get(device.id)
    if (cached && Date.now() - cached.lastUsed < this.SESSION_TTL_MS) {
      cached.lastUsed = Date.now()
      return cached.session
    }

    // Close old session if it exists
    if (cached) {
      this.closeSession(cached.session)
      this.sessionPool.delete(device.id)
    }

    const session = this.createSession(device)
    this.sessionPool.set(device.id, { session, lastUsed: Date.now() })
    return session
  }

  /** Release a session back to the pool (mark it as recently used). */
  private releaseSession(device: Device): void {
    const cached = this.sessionPool.get(device.id)
    if (cached) {
      cached.lastUsed = Date.now()
    }
  }

  /** Build a net-snmp session for the given device */
  private createSession(device: Device): any {
    const options: any = {
      port: device.snmpPort || 161,
      retries: device.snmpRetries ?? 1,
      timeout: (device.snmpTimeout || 5) * 1000,
      transport: 'udp4',
      trapPort: 162,
      idBitsSize: 32,
    }

    if (device.snmpVersion === 3) {
      const v3Options: any = {
        ...options,
      }

      // Determine effective security level — fall back if priv fields are missing
      let effectiveLevel = device.snmpSecurityLevel?.toLowerCase() || 'noauthnopriv'
      if (effectiveLevel === 'authpriv' && !device.snmpPrivPassword) {
        effectiveLevel = 'authnopriv'
        logger.warn(
          `Device ${device.id}: authPriv selected but no priv password — falling back to authNoPriv`
        )
      }
      if (
        (effectiveLevel === 'authnopriv' || effectiveLevel === 'authpriv') &&
        !device.snmpAuthPassword
      ) {
        effectiveLevel = 'noauthnopriv'
        logger.warn(
          `Device ${device.id}: auth required but no auth password — falling back to noAuthNoPriv`
        )
      }

      const userOptions: any = {
        name: device.snmpUsername || '',
        level: this.mapSecurityLevel(effectiveLevel),
      }

      if (device.snmpAuthPassword && effectiveLevel !== 'noauthnopriv') {
        userOptions.authProtocol =
          device.snmpAuthProtocol?.toLowerCase() === 'sha'
            ? snmp.AuthProtocols.sha
            : snmp.AuthProtocols.md5
        userOptions.authKey = device.snmpAuthPassword
      }

      if (device.snmpPrivPassword && effectiveLevel === 'authpriv') {
        userOptions.privProtocol =
          device.snmpPrivProtocol?.toLowerCase() === 'aes'
            ? snmp.PrivProtocols.aes
            : snmp.PrivProtocols.des
        userOptions.privKey = device.snmpPrivPassword
      }

      return snmp.createV3Session(device.ipAddress!, userOptions, v3Options)
    }

    // v1 / v2c
    const version = device.snmpVersion === 1 ? snmp.Version1 : snmp.Version2c
    return snmp.createSession(device.ipAddress!, device.snmpCommunity || 'public', {
      ...options,
      version,
    })
  }

  private mapSecurityLevel(level?: string | null): number {
    switch (level?.toLowerCase()) {
      case 'authpriv':
        return snmp.SecurityLevel.authPriv
      case 'authnopriv':
        return snmp.SecurityLevel.authNoPriv
      default:
        return snmp.SecurityLevel.noAuthNoPriv
    }
  }

  private closeSession(session: any): void {
    try {
      session.close()
    } catch (_) {
      /* ignore */
    }
  }

  /** Get a single OID value — uses pooled session */
  public get(device: Device, oid: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const session = this.getSession(device)
      const cleanOid = oid.startsWith('.') ? oid.slice(1) : oid
      session.get([cleanOid], (error: any, varbinds: any[]) => {
        this.releaseSession(device)
        if (error) return reject(error)
        if (snmp.isVarbindError(varbinds[0])) {
          return reject(new Error(snmp.varbindError(varbinds[0])))
        }
        resolve(this.cleanValue(varbinds[0].value))
      })
    })
  }

  /** Walk an OID subtree, return values array — uses pooled session */
  public walk(device: Device, oid: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      const session = this.getSession(device)
      const results: any[] = []
      const cleanOid = oid.startsWith('.') ? oid.slice(1) : oid

      session.subtree(
        cleanOid,
        20,
        (varbinds: any[]) => {
          for (const vb of varbinds) {
            if (!snmp.isVarbindError(vb)) {
              results.push(this.cleanValue(vb.value))
            }
          }
        },
        (error: any) => {
          this.releaseSession(device)
          if (error) return reject(error)
          resolve(results)
        }
      )
    })
  }

  /** Walk an OID subtree, return { oid: value } map — uses pooled session */
  public realWalk(device: Device, oid: string): Promise<Record<string, string>> {
    return new Promise((resolve, reject) => {
      const session = this.getSession(device)
      const results: Record<string, string> = {}
      const cleanOid = oid.startsWith('.') ? oid.slice(1) : oid

      session.subtree(
        cleanOid,
        20,
        (varbinds: any[]) => {
          for (const vb of varbinds) {
            if (!snmp.isVarbindError(vb)) {
              results[vb.oid] = String(this.cleanValue(vb.value))
            }
          }
        },
        (error: any) => {
          this.releaseSession(device)
          if (error) return reject(error)
          resolve(results)
        }
      )
    })
  }

  /** Test connectivity — try fetching sysDescr */
  public async testConnection(
    device: Device
  ): Promise<{ success: boolean; message: string; sysDescr?: string }> {
    try {
      const value = await this.get(device, STANDARD_OIDS.sysDescr)
      return {
        success: true,
        message: 'Connection successful',
        sysDescr: String(value),
      }
    } catch (err: any) {
      logger.warn(`SNMP test failed for device ${device.id}: ${err.message}`)
      return {
        success: false,
        message: `Connection error: ${err.message}`,
      }
    }
  }

  /** Fetch standard system info OIDs in a single request */
  public async getSystemInfo(device: Device): Promise<Record<string, any>> {
    const oidMap: Record<string, string> = {
      sysDescr: STANDARD_OIDS.sysDescr,
      sysName: STANDARD_OIDS.sysName,
      sysLocation: STANDARD_OIDS.sysLocation,
      sysContact: STANDARD_OIDS.sysContact,
      sysUpTime: STANDARD_OIDS.sysUpTime,
    }

    const oids = Object.values(oidMap).map((o) => (o.startsWith('.') ? o.slice(1) : o))
    const names = Object.keys(oidMap)
    const result: Record<string, any> = {}

    return new Promise((resolve) => {
      const session = this.getSession(device)
      session.get(oids, (error: any, varbinds: any[]) => {
        this.releaseSession(device)

        if (error) {
          logger.debug(
            `SNMP getSystemInfo batched failed for device ${device.id}: ${error.message}`
          )
          return resolve({})
        }

        for (let i = 0; i < names.length; i++) {
          const vb = varbinds[i]
          if (vb && !snmp.isVarbindError(vb)) {
            result[names[i]] = this.cleanValue(vb.value)
          } else {
            result[names[i]] = null
          }
        }
        resolve(result)
      })
    })
  }

  public async getProcesses(device: Device): Promise<any[]> {
    try {
      const [pids, names, types, statuses, cpus, memories] = await Promise.all([
        this.walk(device, STANDARD_OIDS.hrSWRunIndex),
        this.walk(device, STANDARD_OIDS.hrSWRunName),
        this.walk(device, STANDARD_OIDS.hrSWRunType),
        this.walk(device, STANDARD_OIDS.hrSWRunStatus),
        this.walk(device, STANDARD_OIDS.hrSWRunPerfCPU),
        this.walk(device, STANDARD_OIDS.hrSWRunPerfMem),
      ]).catch((e) => {
        logger.error(`Promise.all failed for getProcesses: ${e.message}`)
        throw e
      })

      if (!pids || pids.length === 0) {
        logger.debug(`No processes found for device ${device.id}.`)
        return []
      }

      const statusMap: Record<number, string> = {
        1: 'running',
        2: 'runnable',
        3: 'stopped',
        4: 'invalid',
        0: 'unknown',
      }

      const now = Date.now()
      let deviceHistory = this.cpuHistory.get(device.id)
      if (!deviceHistory) {
        deviceHistory = new Map()
        this.cpuHistory.set(device.id, deviceHistory)
      }
      // Use preloaded spec if available to avoid redundant protocol calls
      const cpuCores = device.spec?.cpuCores || 1

      const processes = pids.map((pid, i) => {
        const pidNum = Number(pid)
        const cpuTime = Number(cpus[i] ?? 0)

        let cpuPercent = 0
        const hist = deviceHistory!.get(pidNum)

        if (hist) {
          let cpuDelta = cpuTime - hist.cpuTime
          const timeDelta = (now - hist.timestamp) / 10 // centi-seconds

          // Handle 32-bit Counter Roll-over (hrSWRunPerfCPU can wrap around)
          if (cpuDelta < 0) {
            cpuDelta = Math.pow(2, 32) - hist.cpuTime + cpuTime
          }

          // Ensure at least 1 second (> 100 centi-seconds) for a stable reading 
          if (cpuDelta > 0 && timeDelta > 100) {
            const rawCpu = (cpuDelta / timeDelta) * 100
            cpuPercent = rawCpu / cpuCores

            // Only update history when we have a valid measurement
            deviceHistory!.set(pidNum, { cpuTime, timestamp: now })
          } else if (cpuDelta < 0) {
            // Reset if it's still negative (unlikely or process restarted)
            deviceHistory!.set(pidNum, { cpuTime, timestamp: now })
          }
          // If cpuDelta is 0 or time window is too small, we don't update history,
          // allowing the window to expand for the next poll.
        } else {
          // First time seeing this PID
          deviceHistory!.set(pidNum, { cpuTime, timestamp: now })
        }

        return {
          pid: pidNum,
          name: names[i] ?? 'Unknown',
          type: Number(types[i] ?? 1),
          status: statusMap[Number(statuses[i] ?? 0)] ?? 'unknown',
          cpu_time: cpuTime,
          cpu_percent: Math.round(cpuPercent * 100) / 100,
          memory: Number(memories[i] ?? 0),
        }
      })

      // Optional: Cleanup old PIDs from history that are no longer in the current poll
      // (Simplified: if history gets too large, we could clear it, but for now PIDs are usually recycled)
      if (deviceHistory.size > 500) {
        const currentPids = new Set(pids.map(Number))
        for (const hPid of deviceHistory.keys()) {
          if (!currentPids.has(hPid)) deviceHistory.delete(hPid)
        }
      }

      processes.sort((a, b) => b.memory - a.memory)
      return processes.slice(0, 100)
    } catch (err: any) {
      logger.error(`Failed to get processes for device ${device.id}`, err)
      return []
    }
  }

  private cleanValue(value: any): any {
    if (Buffer.isBuffer(value)) {
      return value.toString('utf8').replace(/\0/g, '').trim()
    }
    if (typeof value === 'string') {
      const trimmed = value.trim().replace(/^"|"$/g, '')
      if (!Number.isNaN(Number(trimmed)) && trimmed !== '') return Number(trimmed)
      return trimmed
    }
    return value
  }

  public async getCpuLoad(device: Device): Promise<number | null> {
    try {
      const loads = await this.walk(device, STANDARD_OIDS.hrProcessorLoad)
      if (loads.length > 0) {
        const validLoads = loads.map((l) => Number(l)).filter((l) => !Number.isNaN(l))
        if (validLoads.length > 0) {
          return validLoads.reduce((a, b) => a + b, 0) / validLoads.length
        }
      }
    } catch (e: any) {
      logger.debug(`hrProcessorLoad failed for device ${device.id}: ${e.message}`)
    }

    try {
      const load = await this.get(device, STANDARD_OIDS.laLoadInt)
      if (load !== null) return Number(load)
    } catch (e: any) {
      logger.debug(`laLoadInt fallback failed for device ${device.id}: ${e.message}`)
    }

    return null
  }

  public async getMemoryUsage(
    device: Device
  ): Promise<{ value: number; unit: string; metadata: any } | null> {
    try {
      const [totalReal, availReal] = await Promise.all([
        this.get(device, STANDARD_OIDS.memTotalReal),
        this.get(device, STANDARD_OIDS.memAvailReal),
      ])

      if (totalReal && availReal && Number(totalReal) > 0) {
        const usedPercent = ((Number(totalReal) - Number(availReal)) / Number(totalReal)) * 100
        return {
          value: Math.round(usedPercent * 100) / 100,
          unit: '%',
          metadata: {
            total_kb: Number(totalReal),
            avail_kb: Number(availReal),
            used_kb: Number(totalReal) - Number(availReal),
          },
        }
      }
    } catch (e: any) {
      logger.debug(`UCD-SNMP memory failed for device ${device.id}: ${e.message}`)
    }

    try {
      const types = await this.walk(device, STANDARD_OIDS.hrStorageType)
      const sizes = await this.walk(device, STANDARD_OIDS.hrStorageSize)
      const usedArr = await this.walk(device, STANDARD_OIDS.hrStorageUsed)

      for (const [i, storageType] of types.entries()) {
        if (String(storageType).includes('1.3.6.1.2.1.25.2.1.2')) {
          const totalBlocks = Number(sizes[i] ?? 0)
          const usedBlocks = Number(usedArr[i] ?? 0)
          if (totalBlocks > 0) {
            const pct = (usedBlocks / totalBlocks) * 100
            return {
              value: Math.round(pct * 100) / 100,
              unit: '%',
              metadata: {
                total_blocks: totalBlocks,
                used_blocks: usedBlocks,
              },
            }
          }
        }
      }
    } catch (e: any) {
      logger.debug(`hrStorageTable fallback failed for device ${device.id}: ${e.message}`)
    }

    try {
      const total = await this.get(device, STANDARD_OIDS.hrMemorySize)
      if (total) {
        return {
          value: 0,
          unit: '%',
          metadata: { total_kb: Number(total) },
        }
      }
    } catch (e: any) {
      logger.debug(`hrMemorySize fallback failed: ${e.message}`)
    }
    return null
  }

  public async getDiskUsage(device: Device): Promise<any[]> {
    try {
      const paths = await this.walk(device, STANDARD_OIDS.dskPath)
      if (paths.length > 0) {
        const [percents, totals, used] = await Promise.all([
          this.walk(device, STANDARD_OIDS.dskPercent),
          this.walk(device, STANDARD_OIDS.dskTotal),
          this.walk(device, STANDARD_OIDS.dskUsed),
        ])

        return paths.map((path, i) => ({
          value: Number(percents[i] ?? 0),
          unit: '%',
          identifier: String(path),
          metadata: {
            total_kb: Number(totals[i] ?? 0),
            used_kb: Number(used[i] ?? 0),
            path: String(path),
          },
        }))
      }
    } catch (e: any) {
      logger.debug(`dskTable failed for device ${device.id}: ${e.message}`)
    }

    try {
      const [descriptions, sizes, usedArr, units] = await Promise.all([
        this.walk(device, STANDARD_OIDS.hrStorageDescr),
        this.walk(device, STANDARD_OIDS.hrStorageSize),
        this.walk(device, STANDARD_OIDS.hrStorageUsed),
        this.walk(device, STANDARD_OIDS.hrStorageAllocationUnits),
      ])

      const results: any[] = []
      for (const [i, description] of descriptions.entries()) {
        const desc = String(description ?? '')
        const totalBlocks = Number(sizes[i] ?? 0)
        const usedBlocks = Number(usedArr[i] ?? 0)
        const unit = Number(units[i] ?? 0)

        if (totalBlocks === 0) continue
        if (!desc.startsWith('/') && !desc.match(/^[A-Z]:\\/)) continue

        const pct = (usedBlocks / totalBlocks) * 100
        const totalKb = (totalBlocks * unit) / 1024
        const usedKb = (usedBlocks * unit) / 1024

        results.push({
          value: Math.round(pct * 100) / 100,
          unit: '%',
          identifier: desc,
          metadata: {
            total_kb: Math.round(totalKb),
            used_kb: Math.round(usedKb),
            total_blocks: totalBlocks,
            used_blocks: usedBlocks,
            allocation_units: unit,
            path: desc,
          },
        })
      }
      return results
    } catch (e: any) {
      logger.debug(`hrStorageTable fallback failed for device ${device.id}: ${e.message}`)
    }

    return []
  }

  public async getNetworkInterfaces(device: Device): Promise<any[]> {
    try {
      // Fetch both 32-bit and 64-bit counters + descriptions and status
      const [descriptions, inOctets, outOctets, inHCOctets, outHCOctets, statuses] =
        await Promise.all([
          this.walk(device, STANDARD_OIDS.ifDescr),
          this.walk(device, STANDARD_OIDS.ifInOctets),
          this.walk(device, STANDARD_OIDS.ifOutOctets),
          this.walk(device, STANDARD_OIDS.ifHCInOctets).catch(() => []), // 64-bit counters might not be supported
          this.walk(device, STANDARD_OIDS.ifHCOutOctets).catch(() => []),
          this.walk(device, STANDARD_OIDS.ifOperStatus),
        ])

      const statusMap: Record<number, string> = {
        1: 'up',
        2: 'down',
        3: 'testing',
        4: 'unknown',
        5: 'dormant',
        6: 'notPresent',
        7: 'lowerLayerDown',
      }

      const now = Date.now()
      let deviceNetHistory = this.netHistory.get(device.id)
      if (!deviceNetHistory) {
        deviceNetHistory = new Map()
        this.netHistory.set(device.id, deviceNetHistory)
      }

      return descriptions.slice(0, 15).map((desc, i) => {
        const interfaceName = String(desc)
        // Use 64-bit counters if available, otherwise fallback to 32-bit
        const currentRx = inHCOctets[i] !== undefined ? Number(inHCOctets[i]) : Number(inOctets[i] ?? 0)
        const currentTx = outHCOctets[i] !== undefined ? Number(outHCOctets[i]) : Number(outOctets[i] ?? 0)

        let speedIn = 0
        let speedOut = 0
        const hist = deviceNetHistory!.get(interfaceName)

        if (hist) {
          const timeDelta = (now - hist.timestamp) / 1000 // in seconds
          if (timeDelta > 0) {
            // Speed = (Current reading - Previous reading) / Time
            // We use Math.max(0) in case the counter reset
            speedIn = Math.max(0, currentRx - hist.rx) / timeDelta
            speedOut = Math.max(0, currentTx - hist.tx) / timeDelta
          }
        }

        // Update history for the next reading
        deviceNetHistory!.set(interfaceName, { rx: currentRx, tx: currentTx, timestamp: now })

        return {
          name: interfaceName,
          in_octets: Math.round(speedIn), // Now returning Speed (Bytes/sec)
          out_octets: Math.round(speedOut),
          status: statusMap[Number(statuses[i] ?? 2)] ?? 'unknown',
        }
      })
    } catch (e: any) {
      logger.debug(`Network collect failed for device ${device.id}: ${e.message}`)
      return []
    }
  }

  public async getUptime(device: Device): Promise<number | null> {
    try {
      const uptime = await this.get(device, STANDARD_OIDS.sysUpTime)
      if (uptime !== null) {
        return Math.floor(Number(uptime) / 100)
      }
    } catch (e: any) {
      logger.debug(`Uptime collect failed for device ${device.id}: ${e.message}`)
    }
    return null
  }

  public async executeCustomQuery(device: Device, query: string): Promise<number | null> {
    try {
      const raw = await this.get(device, query)
      const value = typeof raw === 'number' ? raw : Number(raw)
      return !Number.isNaN(value) ? value : null
    } catch (e: any) {
      logger.debug(`Custom query failed for device ${device.id}: ${e.message}`)
      return null
    }
  }

  private identifyOs(sysDescr: string): { osName: string | null; osVersion: string | null } {
    if (!sysDescr) return { osName: null, osVersion: null }

    const desc = sysDescr.toLowerCase()
    let osName: string | null = null
    let osVersion: string | null = null

    if (desc.includes('windows')) {
      osName = 'Windows'
      // Try to get a more specific version from sysDescr first
      const buildMatch = sysDescr.match(/build\s+(\d+)/i)
      const versionMatch = sysDescr.match(/version\s+([\d\.]+)/i)

      if (buildMatch) {
        osVersion = versionMatch
          ? `${versionMatch[1]} (Build ${buildMatch[1]})`
          : `Build ${buildMatch[1]}`
      } else {
        osVersion = versionMatch ? versionMatch[1].trim() : null
      }

      // If it's just reporting 6.3 (NT version), try to find "Windows 11" or "Windows 10" etc.
      const marketingMatch = sysDescr.match(/Windows\s+([\d\.\w\s]+?)(?=\s|$|version|build)/i)
      if (marketingMatch && (!osVersion || osVersion === '6.3')) {
        osVersion = marketingMatch[1].trim()
      }
    } else if (desc.includes('linux')) {
      osName = 'Linux'
      const match = sysDescr.match(/linux\s+version\s+([\d\.-]+)/i) || sysDescr.match(/#(\d+.*?) /)
      osVersion = match ? match[1].trim() : null

      if (desc.includes('ubuntu')) osName = 'Ubuntu'
      else if (desc.includes('debian')) osName = 'Debian'
      else if (desc.includes('centos')) osName = 'CentOS'
      else if (desc.includes('red hat')) osName = 'Red Hat'
    } else if (desc.includes('cisco')) {
      osName = 'Cisco IOS'
      const match =
        sysDescr.match(/version\s+([\d\.\(\)\w]+)/i) ||
        sysDescr.match(/software\s+\(([\w\d\-]+)\),\s+version\s+([\d\.]+)/i)
      osVersion = match ? match[1] : null
    }

    return { osName, osVersion }
  }

  public async getDeviceSpecs(device: Device): Promise<DeviceSpecs | null> {
    let cpuCores: number | null = null
    try {
      const loads = await this.walk(device, STANDARD_OIDS.hrProcessorLoad)
      cpuCores = loads.length > 0 ? loads.length : null
    } catch {}

    let ramTotalGb: number | null = null
    let storageTotalGb: number | null = null

    try {
      const [types, units, sizes, descriptions] = await Promise.all([
        this.walk(device, STANDARD_OIDS.hrStorageType),
        this.walk(device, STANDARD_OIDS.hrStorageAllocationUnits),
        this.walk(device, STANDARD_OIDS.hrStorageSize),
        this.walk(device, STANDARD_OIDS.hrStorageDescr),
      ])

      const RAM_TYPE = '.1.3.6.1.2.1.25.2.1.2'
      const DISK_TYPE = '.1.3.6.1.2.1.25.2.1.4'

      let totalRamBytes = 0
      let totalDiskBytes = 0

      for (let i = 0; i < types.length; i++) {
        const type = String(types[i])
        const unit = Number(units[i] || 0)
        const size = Number(sizes[i] || 0)
        const desc = String(descriptions[i] || '').toLowerCase()

        if (type === RAM_TYPE || desc.includes('physical memory') || desc.includes('ram')) {
          totalRamBytes += size * unit
        } else if (type === DISK_TYPE || desc.startsWith('/') || desc.match(/^[a-z]:\\/)) {
          totalDiskBytes += size * unit
        }
      }

      if (totalRamBytes > 0) {
        ramTotalGb = Math.round((totalRamBytes / 1024 / 1024 / 1024) * 100) / 100
      }
      if (totalDiskBytes > 0) {
        storageTotalGb = Math.round((totalDiskBytes / 1024 / 1024 / 1024) * 100) / 100
      }
    } catch (e: any) {
      logger.debug(`SNMP getDeviceSpecs hrStorageTable failed: ${e.message}`)
    }

    // Fallbacks
    if (!ramTotalGb) {
      try {
        const total = await this.get(device, STANDARD_OIDS.hrMemorySize)
        if (total) {
          ramTotalGb = Math.round((Number(total) / 1024 / 1024) * 100) / 100
        }
      } catch {}
    }

    if (!ramTotalGb) {
      try {
        const total = await this.get(device, STANDARD_OIDS.memTotalReal)
        if (total) {
          ramTotalGb = Math.round((Number(total) / 1024 / 1024) * 100) / 100
        }
      } catch {}
    }

    const { osName, osVersion } = this.identifyOs(device.sysDescr || '')

    return {
      cpuCores: cpuCores || null,
      ramTotalGb: ramTotalGb || null,
      storageTotalGb: storageTotalGb || null,
      osName: osName || null,
      osVersion: osVersion || null,
    }
  }
}

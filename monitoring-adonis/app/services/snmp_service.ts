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
  private sessionPool = new Map<number, { session: any; lastUsed: number; params: string }>()
  private readonly SESSION_TTL_MS = 30_000 // 30 seconds

  private static cpuHistory = new Map<number, Map<number, { cpuTime: number; timestamp: number }>>()
  private static netHistory = new Map<
    number,
    Map<string, { rx: number; tx: number; timestamp: number }>
  >()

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
    const params = JSON.stringify({
      ip: device.ip_address,
      port: device.snmp_port,
      version: device.snmp_version,
      community: device.snmp_community,
      user: device.snmp_username,
      authPass: device.snmp_auth_password,
      privPass: device.snmp_priv_password,
      level: device.snmp_security_level,
    })

    const cached = this.sessionPool.get(device.id)
    if (cached && Date.now() - cached.lastUsed < this.SESSION_TTL_MS && cached.params === params) {
      cached.lastUsed = Date.now()
      return cached.session
    }

    // Close old session if it exists (either expired or params changed)
    if (cached) {
      this.closeSession(cached.session)
      this.sessionPool.delete(device.id)
    }

    const session = this.createSession(device)

    // Attach an error handler so malformed SNMP responses don't crash the process.
    // The net-snmp library emits 'error' events (e.g. "Value read as integer null")
    // when it receives garbled UDP packets. Without this listener Node.js treats it
    // as an unhandled error and terminates.
    session.on?.('error', (err: Error) => {
      logger.warn(`[SnmpService] Session error for device ${device.id}: ${err.message}`)
    })

    this.sessionPool.set(device.id, { session, lastUsed: Date.now(), params })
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
      port: device.snmp_port || 161,
      retries: device.snmp_retries ?? 1,
      timeout: (device.snmp_timeout || 5) * 1000,
      transport: 'udp4',
      trapPort: 162,
      idBitsSize: 32,
    }

    if (device.snmp_version === 3) {
      const v3Options: any = {
        ...options,
      }

      // Determine effective security level — fall back if priv fields are missing
      let effectiveLevel = device.snmp_security_level?.toLowerCase() || 'noauthnopriv'
      if (effectiveLevel === 'authpriv' && !device.snmp_priv_password) {
        effectiveLevel = 'authnopriv'
        logger.warn(
          `Device ${device.id}: authPriv selected but no priv password — falling back to authNoPriv`
        )
      }
      if (
        (effectiveLevel === 'authnopriv' || effectiveLevel === 'authpriv') &&
        !device.snmp_auth_password
      ) {
        effectiveLevel = 'noauthnopriv'
        logger.warn(
          `Device ${device.id}: auth required but no auth password — falling back to noAuthNoPriv`
        )
      }

      const userOptions: any = {
        name: device.snmp_username || '',
        level: this.mapSecurityLevel(effectiveLevel),
      }

      if (device.snmp_auth_password && effectiveLevel !== 'noauthnopriv') {
        userOptions.authProtocol =
          device.snmp_auth_protocol?.toLowerCase() === 'sha'
            ? snmp.AuthProtocols.sha
            : snmp.AuthProtocols.md5
        userOptions.authKey = device.snmp_auth_password
      }

      if (device.snmp_priv_password && effectiveLevel === 'authpriv') {
        userOptions.privProtocol =
          device.snmp_priv_protocol?.toLowerCase() === 'aes'
            ? snmp.PrivProtocols.aes
            : snmp.PrivProtocols.des
        userOptions.privKey = device.snmp_priv_password
      }

      return snmp.createV3Session(device.ip_address!, userOptions, v3Options)
    }

    // v1 / v2c
    const version = device.snmp_version === 1 ? snmp.Version1 : snmp.Version2c
    return snmp.createSession(device.ip_address!, device.snmp_community || 'public', {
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
      const value = await this.get(device, STANDARD_OIDS.sys_descr)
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
  public async getSystemInfo(device: Device, _force?: boolean): Promise<Record<string, any>> {
    const oidMap: Record<string, string> = {
      sys_descr: STANDARD_OIDS.sys_descr,
      sys_name: STANDARD_OIDS.sys_name,
      sys_location: STANDARD_OIDS.sys_location,
      sys_contact: STANDARD_OIDS.sys_contact,
      sys_up_time: STANDARD_OIDS.sys_up_time,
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

        for (const [i, name] of names.entries()) {
          const vb = varbinds[i]
          if (vb && !snmp.isVarbindError(vb)) {
            result[name] = this.cleanValue(vb.value)
          } else {
            result[name] = null
          }
        }
        resolve(result)
      })
    })
  }

  public async getProcesses(device: Device, _force?: boolean): Promise<any[]> {
    try {
      // Use realWalk for hrSWRunPerfCPU and hrSWRunPerfMem because they live in
      // a different SNMP table (hrSWRunPerfTable .1.3.6.1.2.1.25.5.1.1) than the
      // process info OIDs (hrSWRunTable .1.3.6.1.2.1.25.4.2.1). Using plain walk()
      // returns flat arrays that easily get misaligned when the two tables have
      // different entry counts. realWalk returns {oid: value} maps so we can join
      // by the OID suffix (= process index).
      const [pids, names, types, statuses, cpuMap, memMap] = await Promise.all([
        this.walk(device, STANDARD_OIDS.hrSWRunIndex),
        this.walk(device, STANDARD_OIDS.hrSWRunName),
        this.walk(device, STANDARD_OIDS.hrSWRunType),
        this.walk(device, STANDARD_OIDS.hrSWRunStatus),
        this.realWalk(device, STANDARD_OIDS.hrSWRunPerfCPU),
        this.realWalk(device, STANDARD_OIDS.hrSWRunPerfMem),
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

      // Build lookup maps keyed by the OID suffix (process index)
      // e.g. OID "1.3.6.1.2.1.25.5.1.1.1.1234" → suffix "1234"
      const cpuByPid = new Map<string, number>()
      for (const [oid, val] of Object.entries(cpuMap)) {
        const suffix = oid.substring(oid.lastIndexOf('.') + 1)
        cpuByPid.set(suffix, Number(val))
      }
      const memByPid = new Map<string, number>()
      for (const [oid, val] of Object.entries(memMap)) {
        const suffix = oid.substring(oid.lastIndexOf('.') + 1)
        memByPid.set(suffix, Number(val))
      }

      const now = Date.now()
      let deviceHistory = SnmpService.cpuHistory.get(device.id)
      if (!deviceHistory) {
        deviceHistory = new Map()
        SnmpService.cpuHistory.set(device.id, deviceHistory)
      }
      // Use preloaded spec if available to avoid redundant protocol calls
      const cpu_cores = device.spec?.cpu_cores || 1

      // Check if we have ANY prior history for this device (= not the first poll)
      const hasHistory = deviceHistory.size > 0

      // Gather raw process data with cumulative cpuTime
      const rawProcesses = pids.map((pid, i) => {
        const pidNum = Number(pid)
        const pidStr = String(pidNum)
        const cpuTime = cpuByPid.get(pidStr) ?? 0
        const memKb = memByPid.get(pidStr) ?? 0

        return {
          pid: pidNum,
          name: names[i] ?? 'Unknown',
          type: Number(types[i] ?? 1),
          status: statusMap[Number(statuses[i] ?? 0)] ?? 'unknown',
          cpu_time: cpuTime,
          cpu_percent: 0,
          memory: Number.parseFloat((memKb / 1024).toFixed(2)),
        }
      })

      if (hasHistory) {
        // ── Delta-based calculation (second+ poll) ──
        for (const proc of rawProcesses) {
          const hist = deviceHistory.get(proc.pid)
          if (hist) {
            let cpuDelta = proc.cpu_time - hist.cpuTime
            const timeDelta = (now - hist.timestamp) / 10 // centi-seconds

            // Handle 32-bit Counter Wrap-around
            if (cpuDelta < 0) {
              cpuDelta = cpuDelta + 4294967296
            }

            if (cpuDelta > 0 && timeDelta > 0) {
              const rawCpu = (cpuDelta / timeDelta) * 100
              proc.cpu_percent = Number.parseFloat((rawCpu / cpu_cores).toFixed(2))
            }
          }
          // Always update history so we have fresh baseline for next poll
          deviceHistory.set(proc.pid, { cpuTime: proc.cpu_time, timestamp: now })
        }
      } else {
        // ── Proportional fallback (first poll — no history yet) ──
        // Use overall CPU load × each process's share of total cumulative CPU time.
        // This gives an immediate approximate breakdown instead of returning all zeros.
        const totalCpuTime = rawProcesses.reduce((sum, p) => sum + p.cpu_time, 0)

        if (totalCpuTime > 0) {
          // Get overall CPU load from hrProcessorLoad (already fetched by getCpuLoad)
          let overallCpuLoad: number | null = null
          try {
            overallCpuLoad = await this.getCpuLoad(device)
          } catch {
            // If getCpuLoad fails, estimate ~20% as a reasonable default
          }
          const cpuLoad = overallCpuLoad ?? 20

          for (const proc of rawProcesses) {
            if (proc.cpu_time > 0) {
              const share = proc.cpu_time / totalCpuTime
              proc.cpu_percent = Number.parseFloat((share * cpuLoad).toFixed(2))
            }
          }
        }

        // Set initial history baseline for next delta calculation
        for (const proc of rawProcesses) {
          deviceHistory.set(proc.pid, { cpuTime: proc.cpu_time, timestamp: now })
        }
      }

      // Cleanup old PIDs from history that are no longer in the current poll
      if (deviceHistory.size > 500) {
        const currentPids = new Set(pids.map(Number))
        for (const hPid of deviceHistory.keys()) {
          if (!currentPids.has(hPid)) deviceHistory.delete(hPid)
        }
      }

      rawProcesses.sort((a, b) => b.memory - a.memory)
      return rawProcesses.slice(0, 100)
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

  public async getCpuLoad(device: Device, _force?: boolean): Promise<number | null> {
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
    device: Device,
    _force?: boolean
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

  public async getDiskUsage(device: Device, _force?: boolean): Promise<any[]> {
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

  public async getNetworkInterfaces(device: Device, _force?: boolean): Promise<any[]> {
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
      let deviceNetHistory = SnmpService.netHistory.get(device.id)
      if (!deviceNetHistory) {
        deviceNetHistory = new Map()
        SnmpService.netHistory.set(device.id, deviceNetHistory)
      }

      return descriptions.slice(0, 15).map((desc, i) => {
        const interfaceName = String(desc)
        // Use 64-bit counters if available, otherwise fallback to 32-bit
        const currentRx =
          inHCOctets[i] !== undefined ? Number(inHCOctets[i]) : Number(inOctets[i] ?? 0)
        const currentTx =
          outHCOctets[i] !== undefined ? Number(outHCOctets[i]) : Number(outOctets[i] ?? 0)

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

  public async getUptime(device: Device, _force?: boolean): Promise<number | null> {
    try {
      const uptime = await this.get(device, STANDARD_OIDS.sys_up_time)
      if (uptime !== null) {
        return Math.floor(Number(uptime) / 100)
      }
    } catch (e: any) {
      logger.debug(`Uptime collect failed for device ${device.id}: ${e.message}`)
    }
    return null
  }

  public async getActiveUsers(device: Device, _force?: boolean): Promise<any[] | null> {
    try {
      // Walk tcpConnState (.1.3.6.1.2.1.6.13.1.1) to find connections
      // The OID suffix is: tcpConnLocalAddress(4).tcpConnLocalPort(1).tcpConnRemAddress(4).tcpConnRemPort(1)
      const states = await this.realWalk(device, '1.3.6.1.2.1.6.13.1.1')
      const connections: any[] = []

      const stateMap: Record<number, string> = {
        1: 'CLOSED',
        2: 'LISTEN',
        3: 'SYN_SENT',
        4: 'SYN_RECEIVED',
        5: 'ESTABLISHED',
        6: 'FIN_WAIT_1',
        7: 'FIN_WAIT_2',
        8: 'CLOSE_WAIT',
        9: 'LAST_ACK',
        10: 'CLOSING',
        11: 'TIME_WAIT',
        12: 'DELETE_TCB',
      }

      for (const [oid, state] of Object.entries(states)) {
        const parts = oid.split('.')
        if (parts.length >= 10) {
          const localPort = Number(parts[parts.length - 6])
          const remIp = parts.slice(parts.length - 5, parts.length - 1).join('.')
          const remPort = Number(parts[parts.length - 1])

          const excludedIps = ['0.0.0.0', '127.0.0.1', 'Address', '[::]', '::1', '*', '::', '[::1]']
          if (excludedIps.includes(remIp)) continue
          if (excludedIps.includes(String(localPort))) continue // Just in case a wildcard is in port (though unlikely here)

          connections.push({
            ip: remIp,
            local_port: localPort ?? null,
            remote_port: remPort ?? null,
            protocol: 'tcp',
            state: stateMap[Number(state)] || 'ESTABLISHED',
            process_name: null,
          })
        }
      }
      return connections
    } catch (e: any) {
      logger.debug(`getActiveUsers network walk failed for device ${device.id}: ${e.message}`)
    }

    // Fallback to hrSystemNumUsers (returning empty list with count meta isn't supported anymore, so we return empty)
    return []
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

  private identifyOs(sysDescr: string): { os_name: string | null; os_version: string | null } {
    if (!sysDescr) return { os_name: null, os_version: null }

    const desc = sysDescr.toLowerCase()
    let os_name: string | null = null
    let os_version: string | null = null

    if (desc.includes('windows')) {
      os_name = 'Windows'
      // Try to get a more specific version from sysDescr first
      const buildMatch = sysDescr.match(/build\s+(\d+)/i)
      const versionMatch = sysDescr.match(/version\s+([\d\.]+)/i)

      if (buildMatch) {
        os_version = versionMatch
          ? `${versionMatch[1]} (Build ${buildMatch[1]})`
          : `Build ${buildMatch[1]}`
      } else {
        os_version = versionMatch ? versionMatch[1].trim() : null
      }

      // If it's just reporting 6.3 (NT version), try to find "Windows 11" or "Windows 10" etc.
      const marketingMatch = sysDescr.match(/Windows\s+([\d\.\w\s]+?)(?=\s|$|version|build)/i)
      if (marketingMatch && (!os_version || os_version === '6.3')) {
        os_version = marketingMatch[1].trim()
      }
    } else if (desc.includes('linux')) {
      os_name = 'Linux'
      const match = sysDescr.match(/linux\s+version\s+([\d\.-]+)/i) || sysDescr.match(/#(\d+.*?) /)
      os_version = match ? match[1].trim() : null

      if (desc.includes('ubuntu')) os_name = 'Ubuntu'
      else if (desc.includes('debian')) os_name = 'Debian'
      else if (desc.includes('centos')) os_name = 'CentOS'
      else if (desc.includes('red hat')) os_name = 'Red Hat'
    } else if (desc.includes('cisco')) {
      os_name = 'Cisco IOS'
      const match =
        sysDescr.match(/version\s+([\d\.\(\)\w]+)/i) ||
        sysDescr.match(/software\s+\(([\w\d\-]+)\),\s+version\s+([\d\.]+)/i)
      os_version = match ? match[1] : null
    }

    return { os_name, os_version }
  }
  public async getDeviceSpecs(device: Device, _force?: boolean): Promise<DeviceSpecs | null> {
    let cpu_cores: number | null = null
    try {
      const loads = await this.walk(device, STANDARD_OIDS.hrProcessorLoad)
      cpu_cores = loads.length > 0 ? loads.length : null
    } catch {}

    let ram_total_gb: number | null = null
    let storage_total_gb: number | null = null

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

      for (const [i, type_] of types.entries()) {
        const type = String(type_)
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
        ram_total_gb = Math.round((totalRamBytes / 1024 / 1024 / 1024) * 100) / 100
      }
      if (totalDiskBytes > 0) {
        storage_total_gb = Math.round((totalDiskBytes / 1024 / 1024 / 1024) * 100) / 100
      }
    } catch (e: any) {
      logger.debug(`SNMP getDeviceSpecs hrStorageTable failed: ${e.message}`)
    }

    // Fallbacks
    if (!ram_total_gb) {
      try {
        const total = await this.get(device, STANDARD_OIDS.hrMemorySize)
        if (total) {
          ram_total_gb = Math.round((Number(total) / 1024 / 1024) * 100) / 100
        }
      } catch {}
    }

    if (!ram_total_gb) {
      try {
        const total = await this.get(device, STANDARD_OIDS.memTotalReal)
        if (total) {
          ram_total_gb = Math.round((Number(total) / 1024 / 1024) * 100) / 100
        }
      } catch {}
    }

    const { os_name, os_version } = this.identifyOs(device.sys_descr || '')

    return {
      cpu_cores: cpu_cores || null,
      ram_total_gb: ram_total_gb || null,
      storage_total_gb: storage_total_gb || null,
      os_name: os_name || null,
      os_version: os_version || null,
    }
  }

  /**
   * Captures forensic diagnostics via SNMP (Processes, Network, Connections)
   */
  public async getForensicDiagnostics(device: Device) {
    try {
      const [processes, network, tcpStates, localAddrs, localPorts, remAddrs, remPorts] =
        await Promise.all([
          this.getProcesses(device),
          this.getNetworkInterfaces(device),
          this.walk(device, STANDARD_OIDS.tcpConnState),
          this.walk(device, STANDARD_OIDS.tcpConnLocalAddress),
          this.walk(device, STANDARD_OIDS.tcpConnLocalPort),
          this.walk(device, STANDARD_OIDS.tcpConnRemAddress),
          this.walk(device, STANDARD_OIDS.tcpConnRemPort),
        ])

      const stateMap: Record<number, string> = {
        1: 'CLOSED',
        2: 'LISTEN',
        3: 'SYN_SENT',
        4: 'SYN_RECV',
        5: 'ESTABLISHED',
        6: 'FIN_WAIT1',
        7: 'FIN_WAIT2',
        8: 'CLOSE_WAIT',
        9: 'LAST_ACK',
        10: 'CLOSING',
        11: 'TIME_WAIT',
        12: 'DELETE_TCB',
      }

      const active_connections = tcpStates.map((state, i) => ({
        local_address: String(localAddrs[i] || '0.0.0.0'),
        local_port: Number(localPorts[i] || 0),
        remote_address: String(remAddrs[i] || '0.0.0.0'),
        remote_port: Number(remPorts[i] || 0),
        state: stateMap[Number(state)] || 'UNKNOWN',
      }))

      return {
        source: 'SNMP_HostResources',
        processes: processes.map((p) => ({
          process_id: p.pid,
          name: p.name,
          memory_mb: p.memory,
          status: p.status,
          command_line: `Type: ${p.type}`,
        })),
        active_connections,
        network,
        system_logs: [], // SNMP doesn't natively provide event logs
      }
    } catch (err: any) {
      logger.error(`SNMP forensic capture failed for device ${device.id}: ${err.message}`)
      return {
        source: 'SNMP_Error',
        processes: [],
        active_connections: [],
        network: [],
        system_logs: [],
        error: err.message,
      }
    }
  }

  async getDatabaseMetrics(_device: Device, _force?: boolean): Promise<any[] | null> {
    return null
  }
}

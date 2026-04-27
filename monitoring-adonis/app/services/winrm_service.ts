import { runPowershell } from 'winrm-client' // Adjusted path
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

export default class WinrmService implements DeviceProtocolService {
  private static readonly WINRM_TIMEOUT_MS = 60_000 // Increased to 60s for slow Windows servers
  private netHistory = new Map<number, Map<string, { rx: number; tx: number; timestamp: number }>>()

  private getOptions(device: Device) {
    if (!device.ip_address) {
      throw new Error('Device IP address is missing')
    }

    return {
      host: device.ip_address,
      username: device.winrm_username ?? '',
      password: device.winrm_password ?? '',
      port: device.winrm_port ?? 5985,
      useHttps: device.winrm_use_https ?? false,
      rejectUnauthorized: device.winrm_verify_ssl ?? true,
    }
  }

  /** Race a promise against a timeout — prevents hanging on unreachable hosts */
  private withTimeout<T>(
    promise: Promise<T>,
    ms: number = WinrmService.WINRM_TIMEOUT_MS
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`WinRM request timed out after ${ms}ms`)), ms)
      promise
        .then((v) => {
          clearTimeout(timer)
          resolve(v)
        })
        .catch((e) => {
          clearTimeout(timer)
          reject(e)
        })
    })
  }

  /** Safely convert value to number */
  private toSafeNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null
    if (value === '*') return 0 // Explicitly handle port wildcard
    const num = Number(value)
    return Number.isNaN(num) ? null : num
  }

  /** Execute PowerShell */
  private async executePs(device: Device, command: string): Promise<any> {
    const { host, username, password, port, useHttps, rejectUnauthorized } = this.getOptions(device)

    // NEW: Safely strip comments and join lines with spaces.
    // We use space instead of semicolon because semicolons after '{' are invalid in PowerShell.
    // Query authors should ensure statements are semicolon-terminated if they aren't block-delimited.
    const sanitizedCommand = command
      .split('\n')
      .map((line) => {
        const commentIdx = line.indexOf('#')
        return (commentIdx !== -1 ? line.substring(0, commentIdx) : line).trim()
      })
      .filter((line) => line.length > 0)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()

    try {
      const result = await this.withTimeout(
        runPowershell(
          sanitizedCommand,
          host,
          username,
          password,
          port,
          useHttps,
          rejectUnauthorized
        )
      )

      if (typeof result === 'string') {
        const jsonContent = this.tryExtractJson(result)
        if (jsonContent) {
          try {
            return this.normalizeKeys(JSON.parse(jsonContent))
          } catch {
            // Fallback if parse fails
          }
        }
        return result.trim()
      }

      return this.normalizeKeys(result)
    } catch (error: unknown) {
      let message = error instanceof Error ? error.message : 'Unknown WinRM error'


      logger.error(
        `WinRM execution failed for device ${device.id}: ${message}. Command sent: [${sanitizedCommand}]`
      )

      throw new Error(message)
    }
  }

  /** Try to find a JSON block in a string (between [ ] or { }) */
  private tryExtractJson(text: string): string | null {
    const trimmed = text.trim()
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      return trimmed
    }

    // Try to find the first { or [ and last } or ]
    const startIdx = Math.min(
      trimmed.indexOf('{') === -1 ? Number.MAX_SAFE_INTEGER : trimmed.indexOf('{'),
      trimmed.indexOf('[') === -1 ? Number.MAX_SAFE_INTEGER : trimmed.indexOf('[')
    )
    const endIdx = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'))

    if (startIdx !== Number.MAX_SAFE_INTEGER && endIdx !== -1 && endIdx > startIdx) {
      return trimmed.substring(startIdx, endIdx + 1)
    }

    return null
  }

  /** Recursively normalize object keys to lowercase */
  private normalizeKeys(obj: any): any {
    if (Array.isArray(obj)) {
      return obj.map((v) => this.normalizeKeys(v))
    } else if (obj !== null && typeof obj === 'object') {
      return Object.keys(obj).reduce((acc, key) => {
        acc[key.toLowerCase()] = this.normalizeKeys(obj[key])
        return acc
      }, {} as any)
    }
    return obj
  }

  /** Ensure result is a single object (handles [obj] or obj) */
  private ensureObject(result: any): any {
    if (Array.isArray(result)) {
      return result.length > 0 ? result[0] : null
    }
    return result
  }

  /** Test connection */
  public async testConnection(device: Device): Promise<{
    success: boolean
    message: string
    system_info?: any
  }> {
    try {
      const hostname = await this.executePs(device, 'hostname')
      const info = await this.getSystemInfo(device)

      return {
        success: true,
        message: `Connection successful. Hostname: ${hostname}`,
        system_info: info,
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Connection failed'

      return {
        success: false,
        message: `WinRM connection failed: ${message}`,
      }
    }
  }

  /** Uptime */
  public async getUptime(device: Device, _force?: boolean): Promise<number | null> {
    const info = await this.getSystemInfo(device)
    return info.sys_up_time !== undefined ? Number(info.sys_up_time) : null
  }

  /** Active Users */
  public async getActiveUsers(device: Device, _force?: boolean): Promise<any[] | null> {
    const cmd = `
      $ErrorActionPreference = 'SilentlyContinue';
      $exclude = @('0.0.0.0', '127.0.0.1', 'Address', '[::]', '::1', '*', '::', '[::1]');
      $processes = @{};
      Get-Process | ForEach-Object { $processes[$_.Id] = $_.ProcessName };
      
      $tcp = Get-NetTCPConnection | Select-Object LocalPort, RemoteAddress, RemotePort, State, OwningProcess, @{N='Protocol';E={'tcp'}};
      $udp = Get-NetUDPEndpoint | Select-Object LocalPort, @{N='RemoteAddress';E={''}}, @{N='RemotePort';E={''}}, @{N='State';E={''}}, OwningProcess, @{N='Protocol';E={'udp'}};
      
      $results = ($tcp + $udp) | Where-Object { $exclude -notcontains $_.RemoteAddress } | ForEach-Object {
          $pName = if ($processes.ContainsKey($_.OwningProcess)) { $processes[$_.OwningProcess] } else { 'unknown' };
          [PSCustomObject]@{
              ip = if ($_.RemoteAddress) { $_.RemoteAddress } else { 'unknown' };
              local_port = $_.LocalPort;
              remote_port = if ($_.RemotePort) { $_.RemotePort } else { 0 };
              protocol = $_.Protocol;
              state = if ($_.State) { $_.State.ToString() } else { '' };
              process_name = $pName;
          }
      };
      
      if ($results) { $results | ConvertTo-Json } else { @() | ConvertTo-Json }
    `.trim()

    try {
      const raw = await this.executePs(device, cmd)
      const list = Array.isArray(raw) ? raw : raw ? [raw] : []

      return list.map((c: any) => ({
        ip: c.ip || 'unknown',
        local_port: this.toSafeNumber(c.local_port),
        remote_port: this.toSafeNumber(c.remote_port),
        protocol: c.protocol || 'tcp',
        state: c.state || '',
        process_name: c.process_name || 'unknown',
      }))
    } catch (err: any) {
      logger.debug(`getActiveUsers failed for WinRM device ${device.id}: ${err.message}`)
      return null
    }
  }

  /** System Info */
  public async getSystemInfo(device: Device, _force?: boolean): Promise<Record<string, any>> {
    const cmd = `
      $os = Get-CimInstance Win32_OperatingSystem;
      $registeredOwner = (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -Name 'RegisteredOwner' -ErrorAction SilentlyContinue).RegisteredOwner;
      $registeredOrg = (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -Name 'RegisteredOrganization' -ErrorAction SilentlyContinue).RegisteredOrganization;
      Select-Object -InputObject $os @{N='sysName';E={$_.CSName}},
        @{N='sysDescr';E={$_.Caption + ' ' + $_.OSArchitecture + ' Build ' + $_.BuildNumber}},
        @{N='sysUpTime';E={[Math]::Round((New-TimeSpan -Start $_.LastBootUpTime -End (Get-Date)).TotalSeconds, 0)}},
        @{N='sysLocation';E={if($registeredOwner){$registeredOwner}else{''}}},
        @{N='sysContact';E={if($registeredOrg){$registeredOrg}else{''}}} |
      ConvertTo-Json -Depth 3
    `.trim()

    try {
      const result = this.ensureObject(await this.executePs(device, cmd)) ?? {}
      return {
        sys_name: result.sysname,
        sys_descr: result.sysdescr,
        sys_up_time: result.sysuptime,
        sys_location: result.syslocation,
        sys_contact: result.syscontact,
      }
    } catch {
      return {}
    }
  }

  /** CPU Load - Optimized for Task Manager Parity */
  public async getCpuLoad(device: Device, _force?: boolean): Promise<number | null> {
    const cmd = `
      try {
        (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction Stop).PercentProcessorTime;
      } catch {
        try {
          (Get-Counter -Counter "\\Processor Information(_Total)\\% Processor Utility" -ErrorAction Stop).CounterSamples[0].CookedValue;
        } catch {
          (Get-CimInstance Win32_Processor -ErrorAction Stop | Measure-Object -Property LoadPercentage -Average).Average;
        }
      }
    `.trim()

    try {
      const result = await this.executePs(device, cmd)
      const val = this.toSafeNumber(this.ensureObject(result))
      // Sanitize: ensure valid percentage range
      if (val === null) return null
      return Math.min(100, Math.max(0, Math.round(val * 100) / 100))
    } catch {
      return null
    }
  }

  /** Memory Usage */
  public async getMemoryUsage(
    device: Device,
    _force?: boolean
  ): Promise<{ value: number; unit: string; metadata: any } | null> {
    // Ultra-simplified CSV-style query to bypass JSON issues if they exist
    const cmd = `
      $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue;
      if ($os) {
        $total = $os.TotalVisibleMemorySize;
        $free = $os.FreePhysicalMemory;
        $used = $total - $free;
        $pct = [Math]::Round(($used / $total) * 100, 2);
        'MEM_DATA|{0}|{1}|{2}|{3}' -f $total, $free, $used, $pct;
      } else {
        'ERROR_NO_OS';
      }
    `.trim()

    try {
      const rawResult = await this.executePs(device, cmd)

      if (typeof rawResult === 'string' && rawResult.startsWith('MEM_DATA|')) {
        const parts = rawResult.split('|')
        const total = Number(parts[1])
        const free = Number(parts[2])
        const used = Number(parts[3])
        const pct = Number(parts[4])

        return {
          value: pct,
          unit: '%',
          metadata: {
            total_kb: total,
            used_kb: used,
            free_kb: free,
            source: 'CSV_Win32_OperatingSystem',
          },
        }
      }

      // Fallback to JSON if CSV didn't work (for older logic compatibility)
      const result = this.ensureObject(rawResult)
      const value = result?.value
      const numericValue = typeof value !== 'undefined' ? this.toSafeNumber(value) : null

      if (numericValue !== null) {
        return {
          value: numericValue,
          unit: result.unit ?? '%',
          metadata: result.metadata ?? {},
        }
      } else {
        return null
      }
    } catch (error: any) {
      logger.error(`Memory collection failed for device ${device.id}: ${error.message}`)
      return null
    }
  }

  /** Disk Usage */
  public async getDiskUsage(device: Device, _force?: boolean): Promise<any[]> {
    const cmd = `
      $disks = Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 };
      foreach ($d in $disks) {
        $size = if ($d.Size) { $d.Size } else { 0 };
        $free = if ($d.FreeSpace) { $d.FreeSpace } else { 0 };
        $used = $size - $free;
        $pct = if ($size -gt 0) { [Math]::Round(($used / $size) * 100, 2) } else { 0 };
        'DISK_DATA|{0}|{1}|{2}|{3}' -f $d.DeviceID, $pct, ($size/1KB), ($used/1KB);
      }
    `.trim()

    try {
      const rawResult = await this.executePs(device, cmd)
      const results: any[] = []

      if (typeof rawResult === 'string') {
        const lines = rawResult.split('\n').filter((l) => l.includes('DISK_DATA|'))
        for (const line of lines) {
          const parts = line.trim().split('|')
          results.push({
            identifier: parts[1],
            value: Number(parts[2]),
            unit: '%',
            metadata: {
              total_kb: Number(parts[3]),
              used_kb: Number(parts[4]),
              path: parts[1],
            },
          })
        }
      }

      if (results.length > 0) return results

      // Fallback
      const disks = this.ensureObject(rawResult)
      const list = Array.isArray(disks) ? disks : disks ? [disks] : []
      return list.filter((d: any) => d && typeof d === 'object' && d.identifier !== undefined)
    } catch {
      return []
    }
  }

  /** Network Interfaces */
  public async getNetworkInterfaces(device: Device, _force?: boolean): Promise<any[]> {
    const cmd = `
      $nics = Get-CimInstance Win32_PerfRawData_Tcpip_NetworkInterface;
      $states = Get-CimInstance -Namespace root\\StandardCimv2 -ClassName MSFT_NetAdapter | Select-Object Name, State;
      foreach ($n in $nics) {
        $in = if ($n.BytesReceivedPersec) { [decimal]$n.BytesReceivedPersec } else { [decimal]0 };
        $out = if ($n.BytesSentPersec) { [decimal]$n.BytesSentPersec } else { [decimal]0 };
        $status = 'unknown';
        $match = $states | Where-Object { $_.Name -eq $n.Name };
        if ($match) { $status = if ($match.State -eq 2) { 'up' } else { 'down' } };
        'NET_DATA|{0}|{1}|{2}|{3}' -f $n.Name, $in, $out, $status;
      }
    `.trim()

    try {
      const rawResult = await this.executePs(device, cmd)
      const now = Date.now()
      let deviceNetHistory = this.netHistory.get(device.id)
      if (!deviceNetHistory) {
        deviceNetHistory = new Map()
        this.netHistory.set(device.id, deviceNetHistory)
      }

      const parseNetData = (rawText: string) => {
        const lines = rawText.split('\n').filter((l) => l.includes('NET_DATA|'))
        const parsed: any[] = []
        for (const line of lines) {
          const parts = line.trim().split('|')
          const interfaceName = parts[1]
          const currentRx = Number(parts[2])
          const currentTx = Number(parts[3])
          const status = parts[4] || 'unknown'

          let speedIn = 0
          let speedOut = 0
          const hist = deviceNetHistory!.get(interfaceName)

          if (hist) {
            const timeDelta = (now - hist.timestamp) / 1000 // in seconds
            if (timeDelta > 0) {
              speedIn = Math.max(0, currentRx - hist.rx) / timeDelta
              speedOut = Math.max(0, currentTx - hist.tx) / timeDelta
            }
          }

          deviceNetHistory!.set(interfaceName, {
            rx: currentRx,
            tx: currentTx,
            timestamp: now,
          })

          parsed.push({
            name: interfaceName,
            in_octets: Math.round(speedIn),
            out_octets: Math.round(speedOut),
            status,
          })
        }
        return parsed
      }

      if (typeof rawResult === 'string') {
        const parsed = parseNetData(rawResult)
        if (parsed.length > 0) return parsed
      }

      // Fallback
      const interfaces = this.ensureObject(rawResult)
      const list = Array.isArray(interfaces) ? interfaces : interfaces ? [interfaces] : []
      return list
        .filter((i: any) => i && typeof i === 'object' && i.name !== undefined)
        .map((i: any) => {
          const interfaceName = i.name
          const currentRx = Number(i.in_octets || 0)
          const currentTx = Number(i.out_octets || 0)

          let speedIn = 0
          let speedOut = 0
          const hist = deviceNetHistory!.get(interfaceName)

          if (hist) {
            const timeDelta = (now - hist.timestamp) / 1000
            if (timeDelta > 0) {
              speedIn = Math.max(0, currentRx - hist.rx) / timeDelta
              speedOut = Math.max(0, currentTx - hist.tx) / timeDelta
            }
          }

          deviceNetHistory!.set(interfaceName, { rx: currentRx, tx: currentTx, timestamp: now })

          return {
            ...i,
            in_octets: Math.round(speedIn),
            out_octets: Math.round(speedOut),
          }
        })
    } catch {
      return []
    }
  }

  /** Processes - Refined for accuracy and instance handling */
  public async getProcesses(device: Device, _force?: boolean): Promise<any[]> {
    const cmd = `
      $cpuCores = (Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum;
      if (!$cpuCores) { $cpuCores = 1 };
      Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | 
        Where-Object { $_.Name -notmatch 'idle|_total$|system' } | 
        Sort-Object PercentProcessorTime -Descending | Select-Object -First 50 | ForEach-Object {
          @{
            pid = $_.IDProcess;
            name = $_.Name;
            cpu_percent = [Math]::Round(($_.PercentProcessorTime / $cpuCores), 2);
            memory_mb = [Math]::Round($_.WorkingSetPrivate / 1MB, 2);
            status = 'running'
          }
        } | ConvertTo-Json
    `.trim()

    try {
      const processes = await this.executePs(device, cmd)
      const list = Array.isArray(processes) ? processes : processes ? [processes] : []
      // Deduplicate by PID if needed, though Get-Counter instances are unique
      return list.filter((p: any) => p && typeof p === 'object' && p.pid !== undefined)
    } catch {
      return []
    }
  }

  /** Custom query - usually for numeric values */
  public async executeCustomQuery(device: Device, query: string): Promise<number | null> {
    try {
      return this.toSafeNumber(await this.executePs(device, query))
    } catch {
      return null
    }
  }

  /** Forensic query - returns raw parsed object or string */
  public async executeForensicQuery(device: Device, query: string): Promise<any> {
    try {
      return await this.executePs(device, query)
    } catch (e: any) {
      return { error: e.message }
    }
  }

  /**
   * Captures deep Windows forensics via WinRM/PowerShell (Optimized Single Rountrip)
   */
  public async getForensicDiagnostics(device: Device) {
    const cmd = `
      $ErrorActionPreference = 'SilentlyContinue';
      $processes = Get-CimInstance Win32_Process | Sort-Object -Descending @{Expression={$_.WorkingSetSize + $_.KernelModeTime + $_.UserModeTime}} | 
                   Select-Object -First 10 @{N='process_id';E={$_.ProcessId}}, @{N='name';E={$_.Name}}, @{N='command_line';E={$_.CommandLine}}, @{N='memory_mb';E={[Math]::Round($_.WorkingSetSize / 1MB, 2)}};
      $logs = Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents 100 | 
              Select-Object @{N='time_created';E={$_.TimeCreated}}, @{N='id';E={$_.Id}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}};
      $network = Get-NetTCPConnection -State Established | 
                 Select-Object @{N='local_address';E={$_.LocalAddress}}, @{N='local_port';E={$_.LocalPort}}, @{N='remote_address';E={$_.RemoteAddress}}, @{N='remote_port';E={$_.RemotePort}}, @{N='state';E={$_.State}} | 
                 Select-Object -First 50;

      @{
        processes = $processes;
        logs = $logs;
        network = $network;
      } | ConvertTo-Json -Depth 3
    `.trim()

    try {
      const result = await this.executePs(device, cmd)
      const data = this.ensureObject(result) || {}

      return {
        source: 'Windows_WinRM',
        processes: data.processes || [],
        system_logs: data.logs || [],
        active_connections: data.network || [],
      }
    } catch (err) {
      logger.error(`Forensic capture failed for device ${device.id}: ${err.message}`)
      return {
        source: 'Windows_WinRM_Error',
        processes: [],
        system_logs: [],
        active_connections: [],
        error: err.message,
      }
    }
  }

  public async getDeviceSpecs(device: Device, _force?: boolean) {
    const cmd = `
      $ErrorActionPreference = 'SilentlyContinue';
      function Get-SystemData($Class) {
        try { Get-CimInstance $Class } catch { Get-WmiObject $Class }
      };
      $cpu = Get-SystemData Win32_Processor;
      $os = Get-SystemData Win32_OperatingSystem;
      $disks = Get-SystemData Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 };
      $cpuCores = ($cpu | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum;
      if (!$cpuCores) { $cpuCores = ($cpu | Measure-Object -Property NumberOfCores -Sum).Sum };
      if (!$cpuCores) { $cpuCores = ($cpu | Measure-Object).Count };
      if (!$cpuCores) { $cpuCores = 1 };
      $ramKb = if ($os.TotalVisibleMemorySize) { [double]$os.TotalVisibleMemorySize } else { 0 };
      if (!$ramKb -and $os.TotalPhysicalMemory) { $ramKb = [double]$os.TotalPhysicalMemory / 1kb };
      $storageBytes = ($disks | Measure-Object -Property Size -Sum).Sum;
      @{
        cpuCores = [int]$cpuCores;
        ramTotalGb = [math]::Round($ramKb / 1MB, 2);
        storageTotalGb = [math]::Round($storageBytes / 1GB, 2);
        osName = if ($os.Caption) { $os.Caption } else { 'Windows' };
        osVersion = if ($os.Version) { $os.Version } else { '' };
      } | ConvertTo-Json;
    `.trim()

    try {
      const rawResult = await this.executePs(device, cmd)
      const result = this.ensureObject(rawResult)

      if (!result) return null

      return {
        cpu_cores: result.cpu_cores ?? result.cpucores ?? null,
        ram_total_gb: result.ram_total_gb ?? result.ramtotalgb ?? null,
        storage_total_gb: result.storage_total_gb ?? result.storagetotalgb ?? null,
        os_name: result.os_name ?? result.osname ?? null,
        os_version: result.os_version ?? result.osversion ?? null,
      }
    } catch (err) {
      logger.error(`Failed to get device specs for WinRM device ${device.id}: ${err.message}`)
      return null
    }
  }

  async getDatabaseMetrics(_device: Device, _force?: boolean): Promise<any[] | null> {
    return null
  }
}

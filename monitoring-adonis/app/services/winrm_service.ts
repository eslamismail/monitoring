import { Command, Shell } from 'winrm-client' // Adjusted path
import Device from '#models/device'
import DeviceDatabase from '#models/device_database'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

export default class WinrmService implements DeviceProtocolService {
  private static readonly WINRM_TIMEOUT_MS = 60_000 // Increased to 60s for slow Windows servers
  private netHistory = new Map<number, Map<string, { rx: number; tx: number; timestamp: number }>>()
  private deviceQueues = new Map<number, Promise<void>>()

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
    // Get the current queue for this device (or start with a resolved promise)
    const currentQueue = this.deviceQueues.get(device.id) || Promise.resolve()

    // Create the next task in the chain
    const nextTask = currentQueue.then(async () => {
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
          this.executePsLoop(device, sanitizedCommand)
        )

        if (typeof result === 'string') {
          const jsonContent = this.tryExtractJson(result)
          if (jsonContent) {
            let cleansed = ''
            try {
              cleansed = jsonContent
                .replace(/\0/g, '')
                .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g, '')
              return this.normalizeKeys(JSON.parse(cleansed))
            } catch (err: any) {
              logger.debug(`[executePs] JSON parse failed for device ${device.id}: ${err.message}. Raw preview: ${cleansed.slice(0, 200)}`)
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
    })

    // Update the queue (ignore errors in the chain so it doesn't stay stuck)
    this.deviceQueues.set(
      device.id,
      nextTask.then(() => {}).catch(() => {})
    )

    return nextTask
  }

  /** Run powershell command in a loop fetching all chunks */
  private async executePsLoop(device: Device, sanitizedCommand: string): Promise<string> {
    const { host, username, password, port, useHttps, rejectUnauthorized } =
      this.getOptions(device)

    const authMethod = username.includes('\\') || username.includes('@') ? 'ntlm' : 'basic'
    const params = {
      host,
      port,
      path: '/wsman',
      username,
      password,
      authMethod: authMethod as 'basic' | 'ntlm',
      useHttps,
      rejectUnauthorized,
    }

    let shellParams: any = null
    try {
      const shellId = await Shell.doCreateShell(params)
      shellParams = { ...params, shellId }
      const commandParams = { ...shellParams, command: sanitizedCommand }

      const commandId = await Command.doExecutePowershell(commandParams)
      const receiveParams = { ...commandParams, commandId }

      let accumulatedOutput = ''
      let accumulatedStderr = ''
      let isComplete = false
      const startTime = Date.now()
      const timeout = WinrmService.WINRM_TIMEOUT_MS

      while (!isComplete && (Date.now() - startTime < timeout)) {
        const result = await Command.doReceiveOutputNonBlocking(receiveParams)
        if (result.output) {
          accumulatedOutput += result.output
        }
        if (result.stderr) {
          accumulatedStderr += result.stderr
        }
        if (result.isComplete) {
          isComplete = true
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      if (!isComplete) {
        throw new Error(`Command execution timed out after ${timeout}ms`)
      }

      if (accumulatedOutput) {
        return accumulatedOutput.trim()
      }
      return accumulatedStderr.trim()
    } finally {
      if (shellParams) {
        await Shell.doDeleteShell(shellParams).catch(() => {})
      }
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
    const cmd = `[Math]::Round((New-TimeSpan -Start (Get-CimInstance Win32_OperatingSystem).LastBootUpTime -End (Get-Date)).TotalSeconds, 0)`
    try {
      const result = await this.executePs(device, cmd)
      return this.toSafeNumber(this.ensureObject(result))
    } catch {
      return null
    }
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
      
      if ($results) { $results | ConvertTo-Json -Compress } else { @() | ConvertTo-Json -Compress }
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
      ConvertTo-Json -Depth 3 -Compress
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
        (Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'" -ErrorAction Stop).PercentProcessorUtility;
      } catch {
        try {
          (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction Stop).PercentProcessorTime;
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
        } | ConvertTo-Json -Compress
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
   * Captures deep Windows forensics via WinRM/PowerShell (Optimized Single Roundtrip)
   * Includes: Processes, System Events, Security/Auth Logs, Network, Command History
   */
  public async getForensicDiagnostics(device: Device) {
    const cmd = `
      $ErrorActionPreference = 'SilentlyContinue';

      # Top processes by resource usage
      $processes = Get-CimInstance Win32_Process | Sort-Object -Descending @{Expression={$_.WorkingSetSize + $_.KernelModeTime + $_.UserModeTime}} | 
                   Select-Object -First 10 @{N='process_id';E={[int]$_.ProcessId}}, @{N='name';E={[string]$_.Name}}, @{N='command_line';E={if($_.CommandLine){[string]$_.CommandLine}else{''}}}, @{N='memory_mb';E={[double][Math]::Round($_.WorkingSetSize / 1MB, 2)}};
      
      # Combined and deduplicated system event log (recent + critical log levels)
      $events = @();
      try { $events += Get-WinEvent -FilterHashtable @{LogName='System'} -MaxEvents 150 } catch {}
      try { $events += Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents 100 } catch {}
      $unique_events = @{};
      $filtered_events = @();
      foreach ($e in $events) {
        if (-not $unique_events.ContainsKey($e.RecordId)) {
          $unique_events[$e.RecordId] = $true;
          $filtered_events += $e;
        }
      }
      $system_events = $filtered_events | Sort-Object TimeCreated -Descending | Select-Object -First 200 |
              Select-Object @{N='time_created';E={$_.TimeCreated.ToString('o')}}, @{N='id';E={[int]$_.Id}}, @{N='level';E={[int]$_.Level}}, @{N='level_display_name';E={[string]$_.LevelDisplayName}}, @{N='provider_name';E={[string]$_.ProviderName}}, @{N='message';E={if([string]::IsNullOrEmpty($_.Message)){''}elseif($_.Message.Length -gt 500){[string]$_.Message.Substring(0,500)}else{[string]$_.Message}}};

      # Security / Authentication log (logon, logoff, failed logon, explicit creds, special privs)
      $security = @();
      try {
        $security = Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4624,4625,4634,4648,4672} -MaxEvents 200 | 
                Select-Object @{N='time_created';E={$_.TimeCreated.ToString('o')}}, @{N='id';E={[int]$_.Id}}, @{N='level';E={[int]$_.Level}}, @{N='level_display_name';E={[string]$_.LevelDisplayName}}, @{N='message';E={if([string]::IsNullOrEmpty($_.Message)){''}elseif($_.Message.Length -gt 500){[string]$_.Message.Substring(0,500)}else{[string]$_.Message}}};
      } catch {}

      # Network connections
      $network = Get-NetTCPConnection -State Established | 
                 Select-Object @{N='local_address';E={[string]$_.LocalAddress}}, @{N='local_port';E={[int]$_.LocalPort}}, @{N='remote_address';E={[string]$_.RemoteAddress}}, @{N='remote_port';E={[int]$_.RemotePort}}, @{N='state';E={[string]$_.State}} | 
                 Select-Object -First 50;

      # PowerShell command history per user
      $cmd_history = @();
      try {
        $histFiles = Get-ChildItem 'C:\\Users\\*\\AppData\\Roaming\\Microsoft\\Windows\\PowerShell\\PSReadLine\\ConsoleHost_history.txt' -ErrorAction SilentlyContinue;
        foreach ($f in $histFiles) {
          $userName = $f.FullName.Split('\\')[2];
          $lines = Get-Content $f.FullName -Tail 50 -ErrorAction SilentlyContinue;
          if ($lines) {
            foreach ($l in $lines) {
              $cmd_history += @{ user=[string]$userName; command=[string]$l }
            }
          }
        }
      } catch {}

      @{
        processes = $processes;
        system_events = $system_events;
        security = $security;
        network = $network;
        cmd_history = $cmd_history;
      } | ConvertTo-Json -Depth 3 -Compress
    `.trim()

    try {
      const result = await this.executePs(device, cmd)
      const data = this.ensureObject(result) || {}

      return {
        source: 'Windows_WinRM',
        processes: data.processes || [],
        system_logs: data.system_events || data.logs || [],
        active_connections: data.network || [],
        security_logs: data.security || [],
        command_history: data.cmd_history || [],
      }
    } catch (err) {
      logger.error(`Forensic capture failed for device ${device.id}: ${err.message}`)
      return {
        source: 'Windows_WinRM_Error',
        processes: [],
        system_logs: [],
        active_connections: [],
        security_logs: [],
        command_history: [],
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
      } | ConvertTo-Json -Compress;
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

  async getDatabaseMetricsForConfig(
    device: Device,
    dbConfig: DeviceDatabase,
    force?: boolean
  ): Promise<any[] | null> {
    if (
      dbConfig.db_type !== 'mysql' &&
      dbConfig.db_type !== 'mariadb' &&
      dbConfig.db_type !== 'mssql'
    ) {
      return null
    }

    return this.collectDatabaseMetrics(
      device,
      {
        host: dbConfig.db_host || '127.0.0.1',
        port: dbConfig.db_port || (dbConfig.db_type === 'mssql' ? 1433 : 3306),
        user: dbConfig.db_username || '',
        pass: dbConfig.db_password || '',
        type: dbConfig.db_type,
        label: dbConfig.label,
      },
      force
    )
  }

  /**
   * Internal helper to collect database metrics with Docker support (parity with local agent)
   */
  private dockerCheckCache = new Map<
    string,
    { isDocker?: boolean; value?: number; timestamp: number }
  >()

  /**
   * Internal helper to collect database metrics with Docker support (parity with local agent)
   */
  private async collectDatabaseMetrics(
    device: Device,
    config: {
      host: string
      port: number
      user: string
      pass: string
      type: string
      label?: string
    },
    _force?: boolean
  ): Promise<any[] | null> {
    const { host, port, user, pass, type } = config

    if (type === 'mssql') {
      try {
        // Auto-detect if host is a Docker container on the remote machine
        const cacheKey = `${device.id}_${host}`
        const cached = this.dockerCheckCache.get(cacheKey)
        let isDocker = false

        if (cached && Date.now() - cached.timestamp < 300_000) {
          isDocker = cached.isDocker ?? false
        } else {
          try {
            const containerIdCmd = `if (Get-Command docker -ErrorAction SilentlyContinue) { (docker ps -q -f "name=^${host}$") | Out-String }`
            const output = await this.executePs(device, containerIdCmd)
            const containerId = typeof output === 'string' ? output.trim() : ''
            isDocker = !!containerId && /^[a-f0-9]+$/.test(containerId)
            this.dockerCheckCache.set(cacheKey, { isDocker, timestamp: Date.now() })
          } catch {
            /* ignore */
          }
        }

        const sqlQuery = `
          SET NOCOUNT ON;
          -- 1. General Metrics
          SELECT ''connections'', COUNT(dbid) FROM sys.sysprocesses;
          SELECT ''uptime_min'', DATEDIFF(mi, login_time, GETDATE()) FROM sys.sysprocesses WHERE spid = 1;
          SELECT ''cpu_busy'', @@CPU_BUSY;
          SELECT ''io_busy'', @@IO_BUSY;
          SELECT ''questions'', SUM(CAST(cntr_value AS BIGINT)) FROM sys.dm_os_performance_counters WHERE counter_name = ''Batch Requests/sec'' AND object_name LIKE ''%SQL Statistics%'';
          SELECT ''open_tables'', COUNT(*) FROM sys.dm_os_memory_cache_entries WHERE cacheobjtype = ''Compiled Plan'';
          
          -- 2. Databases List
          SELECT ''---databases---'';
          SELECT DB_NAME(dbid), COUNT(dbid) FROM sys.sysprocesses WHERE dbid > 0 GROUP BY dbid;
          
          SELECT ''---queries---'';
          SELECT CAST(r.session_id AS NVARCHAR(20)) + ''|~|'' + CAST(ISNULL(s.login_name, ''N/A'') AS NVARCHAR(128)) + ''|~|'' + CAST(ISNULL(DB_NAME(r.database_id), ''master'') AS NVARCHAR(128)) + ''|~|'' + CAST(ISNULL(r.status, ''N/A'') AS NVARCHAR(20)) + ''|~|'' + CAST(ISNULL(r.total_elapsed_time, 0) / 1000.0 AS NVARCHAR(20)) + ''|~|'' + REPLACE(REPLACE(CAST(ISNULL(t.text, ''N/A'') AS NVARCHAR(MAX)), CHAR(10), '' ''), CHAR(13), '' '') + ''|~|'' + CAST(ISNULL(s.host_name, ''N/A'') AS NVARCHAR(128))
          FROM sys.dm_exec_requests r
          INNER JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
          CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
          WHERE r.session_id <> @@SPID;

          SELECT ''---slow_queries---'';
          SELECT TOP 20 REPLACE(REPLACE(CAST(ISNULL(t.text, ''N/A'') AS NVARCHAR(MAX)), CHAR(10), '' ''), CHAR(13), '' '') + ''|~|'' + CAST(CAST(ISNULL(s.total_elapsed_time, 0) AS FLOAT) / CASE WHEN ISNULL(s.execution_count, 0) = 0 THEN 1 ELSE s.execution_count END / 1000000.0 AS NVARCHAR(20)) + ''|~|'' + CAST(s.last_execution_time AS NVARCHAR(32)) + ''|~|'' + CAST(ISNULL(DB_NAME(st.dbid), ''master'') AS NVARCHAR(128))
          FROM sys.dm_exec_query_stats s
          CROSS APPLY sys.dm_exec_sql_text(s.sql_handle) t
          CROSS APPLY sys.dm_exec_sql_text(s.sql_handle) st
          ORDER BY s.total_elapsed_time DESC;
        `
          .replace(/\n/g, ' ')
          .trim()

        let cmd: string
        if (isDocker) {
          // Find the correct sqlcmd path first to avoid complex shell syntax errors
          const findBin = `docker exec -i ${host} sh -c "command -v /opt/mssql-tools18/bin/sqlcmd || command -v /opt/mssql-tools/bin/sqlcmd || command -v sqlcmd"`
          const binPath = await this.executePs(device, findBin)
            .then((out) => (typeof out === 'string' ? out.trim() : 'sqlcmd'))
            .catch(() => 'sqlcmd')

          cmd = `docker exec -i ${host} ${binPath} -S localhost -U ${user} -P "${pass}" -C -W -h -1 -y 0 -Q "${sqlQuery}"`
        } else {
          cmd = `sqlcmd -S ${host},${port || 1433} -U ${user} -P "${pass}" -C -W -h -1 -y 0 -Q "${sqlQuery}"`
        }

        const output = await this.executePs(device, cmd)

        if (typeof output === 'string' && output.trim()) {
          const metrics: any[] = []
          const sections = output.split(/---(\w+)---/)
          const generalLines = sections[0].split('\n')

          // Parse General Metrics
          generalLines.forEach((line) => {
            const parts = line.trim().split(/\s+/)
            if (parts.length >= 2) {
              const [label, value] = parts
              const allowed = [
                'connections',
                'uptime_min',
                'cpu_busy',
                'io_busy',
                'questions',
                'open_tables',
              ]
              if (allowed.includes(label)) {
                const val = parseFloat(value) || 0

                // QPS calculation for 'questions'
                if (label === 'questions') {
                  const qpsKey = `mssql_qps_${device.id}_${host}`
                  const lastUpdateKey = `mssql_update_${device.id}_${host}`

                  const lastQuestions = this.dockerCheckCache.get(qpsKey)?.value
                  const lastUpdate = this.dockerCheckCache.get(lastUpdateKey)?.value

                  if (lastQuestions !== undefined && lastUpdate) {
                    const diff = Date.now() - lastUpdate
                    if (diff > 0) {
                      const qpsValue = (val - lastQuestions) / (diff / 1000)
                      metrics.push({
                        identifier: 'queries_per_second_avg',
                        value: Math.max(0, qpsValue),
                        unit: 'qps',
                        metadata: { db_type: 'mssql' },
                      })
                    }
                  }
                  this.dockerCheckCache.set(qpsKey, { value: val, timestamp: Date.now() })
                  this.dockerCheckCache.set(lastUpdateKey, {
                    value: Date.now(),
                    timestamp: Date.now(),
                  })
                }

                metrics.push({
                  identifier: label,
                  value: val,
                  unit: label.includes('busy')
                    ? 'ticks'
                    : label.includes('min')
                      ? 'minutes'
                      : 'count',
                  metadata: { db_type: 'mssql' },
                })
              }
            }
          })

          // Parse Databases
          const dbIdx = sections.indexOf('databases')
          if (dbIdx !== -1 && sections[dbIdx + 1]) {
            const dbLines = sections[dbIdx + 1]
              .trim()
              .split('\n')
              .filter((l) => l.trim())
            const databases = dbLines
              .map((line) => {
                const parts = line.trim().split(/\s+/)
                if (parts.length >= 2) {
                  return { name: parts[0], connections: parseInt(parts[1]) || 0, active_queries: 0 }
                }
                return null
              })
              .filter(Boolean)

            metrics.push({
              identifier: 'active_databases_list',
              value: databases.length,
              unit: 'databases',
              metadata: { databases, db_type: 'mssql' },
            })
          }

          // Parse Active Queries
          const queryIdx = sections.indexOf('queries')
          if (queryIdx !== -1 && sections[queryIdx + 1]) {
            const queryLines = sections[queryIdx + 1]
              .trim()
              .split('\n')
              .filter((l) => l.trim())
            const active_queries = queryLines
              .map((line) => {
                const parts = line.trim().split('|~|')
                if (parts.length >= 6) {
                  return {
                    id: parts[0],
                    user: parts[1],
                    db: parts[2],
                    state: parts[3],
                    time: parseFloat(parts[4]) || 0,
                    query: parts[5],
                    host: parts[6] || 'N/A',
                  }
                }
                return null
              })
              .filter(Boolean)

            metrics.push({
              identifier: 'active_queries_list',
              value: active_queries.length,
              unit: 'queries',
              metadata: { queries: active_queries, db_type: 'mssql' },
            })

            metrics.push({
              identifier: 'active_queries',
              value: active_queries.length,
              unit: 'queries',
              metadata: { db_type: 'mssql' },
            })
          }

          // Parse Slow Queries
          const slowIdx = sections.indexOf('slow_queries')
          if (slowIdx !== -1 && sections[slowIdx + 1]) {
            const slowLines = sections[slowIdx + 1]
              .trim()
              .split('\n')
              .filter((l) => l.trim())
            const slow_queries = slowLines
              .map((line) => {
                const parts = line.trim().split('|~|')
                if (parts.length >= 4) {
                  return {
                    id: 'MSSQL_SLOW',
                    query: parts[0],
                    time: parseFloat(parts[1]) || 0,
                    start_time: parts[2],
                    db: parts[3],
                    user: 'N/A',
                    is_historical: true,
                  }
                }
                return null
              })
              .filter(Boolean)

            metrics.push({
              identifier: 'slow_queries_list',
              value: slow_queries.length,
              unit: 'queries',
              metadata: { queries: slow_queries, db_type: 'mssql' },
            })

            metrics.push({
              identifier: 'slow_queries',
              value: slow_queries.length,
              unit: 'queries',
              metadata: { db_type: 'mssql' },
            })
          }

          return metrics
        }
        return null
      } catch (err: any) {
        logger.error(
          `MSSQL metrics collection failed for WinRM device ${device.id}${config.label ? ` config "${config.label}"` : ''}: ${err.message}`
        )
        return null
      }
    }

    try {
      // 1. Auto-detect if host is a Docker container on the remote Windows machine
      // Cache the result for 5 minutes per device+host to avoid redundant expensive WinRM calls
      const cacheKey = `${device.id}_${host}`
      const cached = this.dockerCheckCache.get(cacheKey)
      let isDocker = false

      if (cached && Date.now() - cached.timestamp < 300_000) {
        isDocker = cached.isDocker ?? false
      } else {
        try {
          // Use double quotes for the filter to avoid PowerShell regex parsing issues with ^ and $
          const containerIdCmd = `if (Get-Command docker -ErrorAction SilentlyContinue) { (docker ps -q -f "name=^${host}$") | Out-String }`
          const output = await this.executePs(device, containerIdCmd)
          const containerId = typeof output === 'string' ? output.trim() : ''
          isDocker = !!containerId && /^[a-f0-9]+$/.test(containerId)
          this.dockerCheckCache.set(cacheKey, { isDocker, timestamp: Date.now() })
        } catch {
          // Docker not installed or command failed, assume not docker
        }
      }

      let dbHost = host
      if (dbHost === 'localhost') dbHost = '127.0.0.1'

      // 2. Prepare authentication and commands
      const commonArgs = `--connect-timeout=5`
      let auth = `${commonArgs}`
      if (user) auth += ` -u${user}`

      if (isDocker) {
        if (pass) auth += ` -p${pass}`
      } else {
        auth += ` --protocol=tcp`
        if (port) auth += ` -P${port}`
        auth += ` -h${dbHost}`
      }

      const escapedPass = pass.replace(/'/g, "''")
      const envCmd = !isDocker && pass ? `$env:MYSQL_PWD='${escapedPass}'; ` : ''

      const runCmd = (baseCmd: string) => {
        let fullCmd = baseCmd
        if (isDocker) {
          // Pass password via env inside docker exec if available
          const dockerEnv = pass ? `-e MYSQL_PWD='${escapedPass}'` : ''
          fullCmd = `docker exec -i ${dockerEnv} ${host} ${baseCmd}`
        }
        return `${envCmd}${fullCmd} 2>$null`
      }

      const safeExecute = async (baseCmd: string) => {
        try {
          return await this.executePs(device, runCmd(baseCmd))
        } catch (err: any) {
          logger.debug(`Database command failed: ${baseCmd} - ${err.message}`)
          return ''
        }
      }

      const [status, slave, process, history, openTables] = await Promise.all([
        safeExecute(`mysqladmin ${auth} status`),
        safeExecute(`mysql ${auth} -e 'SHOW SLAVE STATUS\\G'`),
        safeExecute(`mysql ${auth} -e 'SHOW FULL PROCESSLIST\\G'`),
        safeExecute(
          `mysql ${auth} -e 'SELECT start_time, user_host, query_time, db, CAST(sql_text AS CHAR) as query FROM mysql.slow_log ORDER BY start_time DESC LIMIT 20\\G'`
        ),
        safeExecute(`mysql ${auth} -e 'SHOW OPEN TABLES WHERE In_use > 0 OR Name_locked > 0\\G'`),
      ])

      // Fallback for open tables if the above is empty
      let finalOpenTables = openTables
      if (!finalOpenTables || !finalOpenTables.trim() || finalOpenTables.includes('Empty set')) {
        finalOpenTables = await safeExecute(
          `mysql ${auth} -e "SELECT TABLE_SCHEMA as 'Database', TABLE_NAME as 'Table', 0 as In_use, 0 as Name_locked FROM information_schema.tables WHERE TABLE_SCHEMA NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys') LIMIT 20\\G"`
        )
      }

      const data = {
        statusoutput: status,
        slaveoutput: slave,
        processoutput: process,
        historyoutput: history,
        openoutput: finalOpenTables,
      }

      return this.parseDatabaseOutput(data, device.id, config.label)
    } catch (err: any) {
      logger.error(
        `Database metrics collection failed for WinRM device ${device.id}${config.label ? ` config "${config.label}"` : ''}: ${err.message}`
      )
      return null
    }
  }

  /**
   * Shared parser for database output from both legacy and per-config collection.
   */
  private parseDatabaseOutput(data: any, _deviceId: number, _label?: string): any[] {
    const metrics: any[] = []

    // 1. Status
    if (data.statusoutput && typeof data.statusoutput === 'string') {
      const statusOutput = data.statusoutput
      const uptime = statusOutput.match(/Uptime:\s+(\d+)/)
      const threads = statusOutput.match(/Threads:\s+(\d+)/)
      const questions = statusOutput.match(/Questions:\s+(\d+)/)
      const slowQueries = statusOutput.match(/Slow queries:\s+(\d+)/)
      const opens = statusOutput.match(/Opens:\s+(\d+)/)
      const flushTables = statusOutput.match(/Flush tables:\s+(\d+)/)
      const openTables = statusOutput.match(/Open tables:\s+(\d+)/)
      const qps = statusOutput.match(/Queries per second avg:\s+([\d.]+)/)

      if (uptime)
        metrics.push({ identifier: 'uptime', value: parseInt(uptime[1], 10), unit: 'seconds' })
      if (threads)
        metrics.push({ identifier: 'threads', value: parseInt(threads[1], 10), unit: 'threads' })
      if (questions)
        metrics.push({
          identifier: 'questions',
          value: parseInt(questions[1], 10),
          unit: 'queries',
        })
      if (slowQueries)
        metrics.push({
          identifier: 'slow_queries',
          value: parseInt(slowQueries[1], 10),
          unit: 'queries',
        })
      if (opens)
        metrics.push({ identifier: 'opens', value: parseInt(opens[1], 10), unit: 'tables' })
      if (flushTables)
        metrics.push({
          identifier: 'flush_tables',
          value: parseInt(flushTables[1], 10),
          unit: 'tables',
        })
      if (openTables)
        metrics.push({
          identifier: 'open_tables',
          value: parseInt(openTables[1], 10),
          unit: 'tables',
        })
      if (qps)
        metrics.push({
          identifier: 'queries_per_second_avg',
          value: parseFloat(qps[1]),
          unit: 'qps',
        })
    }

    // 2. Slave Status
    if (data.slaveoutput && typeof data.slaveoutput === 'string') {
      const slaveOutput = data.slaveoutput
      const ioRunning = slaveOutput.match(/Slave_IO_Running:\s+(\w+)/)
      const sqlRunning = slaveOutput.match(/Slave_SQL_Running:\s+(\w+)/)
      const behind = slaveOutput.match(/Seconds_Behind_Master:\s+(\d+)/)

      if (ioRunning)
        metrics.push({
          identifier: 'slave_io_running',
          value: ioRunning[1].toLowerCase() === 'yes' ? 1 : 0,
          unit: 'status',
          metadata: { text: ioRunning[1] },
        })
      if (sqlRunning)
        metrics.push({
          identifier: 'slave_sql_running',
          value: sqlRunning[1].toLowerCase() === 'yes' ? 1 : 0,
          unit: 'status',
          metadata: { text: sqlRunning[1] },
        })
      if (behind)
        metrics.push({
          identifier: 'seconds_behind_master',
          value: parseInt(behind[1], 10),
          unit: 'seconds',
        })
    }

    const activeQueriesList: any[] = []
    const slowQueriesList: any[] = []

    // 3. Process List
    if (data.processoutput && typeof data.processoutput === 'string') {
      const processOutput = data.processoutput
      const blocks = processOutput.split('***************************')
      const dbCounts: Record<string, number> = {}
      const activeQueriesMap: Record<string, number> = {}

      blocks.forEach((block: string) => {
        if (!block.trim()) return

        const idMatch = block.match(/Id:\s+(\d+)/)
        const userMatch = block.match(/User:\s+([^\n]+)/)
        const hostMatch = block.match(/Host:\s+([^\n]+)/)
        const dbMatch = block.match(/db:\s+([^\n]+)/)
        const commandMatch = block.match(/Command:\s+([^\n]+)/)
        const timeMatch = block.match(/Time:\s+(\d+)/)
        const stateMatch = block.match(/State:\s+([^\n]+)/)
        const infoMatch = block.match(/Info:\s+([\s\S]+)$/)

        if (idMatch) {
          const dbName = !dbMatch || dbMatch[1].trim() === 'NULL' ? 'system' : dbMatch[1].trim()
          const command = commandMatch ? commandMatch[1].trim() : 'Sleep'
          const time = timeMatch ? parseInt(timeMatch[1], 10) : 0
          const info = infoMatch ? infoMatch[1].trim() : ''
          const user = userMatch ? userMatch[1].trim() : ''
          const host = hostMatch ? hostMatch[1].trim() : ''
          const state = stateMatch ? stateMatch[1].trim() : ''

          dbCounts[dbName] = (dbCounts[dbName] || 0) + 1
          if (
            command !== 'Sleep' &&
            command !== 'Connect' &&
            command !== 'Binlog Dump' &&
            command !== 'Daemon'
          ) {
            activeQueriesMap[dbName] = (activeQueriesMap[dbName] || 0) + 1

            if (info && !info.includes('SHOW FULL PROCESSLIST')) {
              const qData = {
                id: idMatch[1],
                user,
                host,
                db: dbName,
                time,
                state,
                query: info,
              }
              activeQueriesList.push(qData)
              if (time >= 5) {
                slowQueriesList.push(qData)
              }
            }
          }
        }
      })

      const databases = Object.keys(dbCounts).map((name) => ({
        name,
        connections: dbCounts[name],
        active_queries: activeQueriesMap[name] || 0,
      }))

      if (databases.length > 0) {
        metrics.push({
          identifier: 'active_databases_list',
          value: databases.length,
          unit: 'databases',
          metadata: { databases },
        })
      }

      if (activeQueriesList.length > 0) {
        metrics.push({
          identifier: 'active_queries_list',
          value: activeQueriesList.length,
          unit: 'queries',
          metadata: { queries: activeQueriesList },
        })
        metrics.push({
          identifier: 'active_queries',
          value: activeQueriesList.length,
          unit: 'queries',
        })
      }
    }

    // 4. Historical slow queries
    const historicalSlowQueries: any[] = []
    if (data.historyoutput && typeof data.historyoutput === 'string') {
      const historyOutput = data.historyoutput
      const hBlocks = historyOutput.split('***************************')
      hBlocks.forEach((block: string) => {
        if (!block.trim()) return
        const timeMatch = block.match(/start_time:\s+([^\n]+)/)
        const userMatch = block.match(/user_host:\s+([^\n]+)/)
        const qTimeMatch = block.match(/query_time:\s+([^\n]+)/)
        const dbMatch = block.match(/db:\s+([^\n]+)/)
        const queryMatch = block.match(/query:\s+([\s\S]+)$/)

        if (queryMatch) {
          const qTimeStr = qTimeMatch ? qTimeMatch[1].trim() : '00:00:00'
          const parts = qTimeStr.split(':')
          let seconds = 0
          if (parts.length === 3) {
            seconds = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2])
          }

          historicalSlowQueries.push({
            id: 'HIST',
            user: userMatch ? userMatch[1].trim() : '',
            db: !dbMatch || dbMatch[1].trim() === 'NULL' ? 'system' : dbMatch[1].trim(),
            time: Math.round(seconds),
            query: queryMatch[1].trim(),
            start_time: timeMatch ? timeMatch[1].trim() : null,
            is_historical: true,
          })
        }
      })
    }

    const mergedSlowQueries = [...slowQueriesList]
    const liveQueriesText = new Set(slowQueriesList.map((q) => q.query))

    historicalSlowQueries.forEach((hq) => {
      if (!liveQueriesText.has(hq.query)) {
        mergedSlowQueries.push(hq)
      }
    })

    if (mergedSlowQueries.length > 0) {
      metrics.push({
        identifier: 'slow_queries_list',
        value: mergedSlowQueries.length,
        unit: 'queries',
        metadata: { queries: mergedSlowQueries },
      })
    }

    // 5. Open Tables
    if (data.openoutput && typeof data.openoutput === 'string') {
      const openOutput = data.openoutput
      const blocks = openOutput.split('***************************')
      const tables: any[] = []

      blocks.forEach((block: string) => {
        if (!block.trim()) return

        const dbMatch = block.match(/Database:\s+([^\n]+)/i) || block.match(/db:\s+([^\n]+)/i)
        const tableMatch = block.match(/Table:\s+([^\n]+)/i)
        const inUseMatch = block.match(/In_use:\s+(\d+)/i)
        const lockedMatch = block.match(/Name_locked:\s+(\d+)/i)

        if (tableMatch) {
          tables.push({
            db: dbMatch ? dbMatch[1].trim() : 'unknown',
            table: tableMatch[1].trim(),
            in_use: inUseMatch ? parseInt(inUseMatch[1], 10) : 0,
            locked: lockedMatch ? parseInt(lockedMatch[1], 10) : 0,
          })
        }
      })

      if (tables.length > 0) {
        metrics.push({
          identifier: 'open_tables_list',
          value: tables.length,
          unit: 'tables',
          metadata: { tables },
        })
      }
    }

    return metrics
  }

  /**
   * Fetch system event logs from Windows via WinRM.
   * Supports pagination.
   */
  async getLogs(
    device: Device,
    page: number = 1,
    limit: number = 50,
    search: string = ''
  ): Promise<any> {
    try {
      // Fetch a larger batch without search filter (faster, avoids Where-Object timeout)
      const batchSize = 500
      const dataScript = `
        Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents ${batchSize} -ErrorAction SilentlyContinue |
        Select-Object @{N='time_created';E={$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss')}}, @{N='level';E={[int]$_.Level}}, @{N='level_display_name';E={$_.LevelDisplayName}}, @{N='message';E={$_.Message}} |
        ConvertTo-Json -Compress
      `

      const dataOutput = await this.executePs(device, dataScript)

      let logs: any[] = []
      if (dataOutput) {
        if (typeof dataOutput === 'string') {
          try {
            const parsed = JSON.parse(dataOutput)
            logs = Array.isArray(parsed) ? parsed : [parsed]
          } catch {
            logs = []
          }
        } else if (Array.isArray(dataOutput)) {
          logs = dataOutput
        } else if (typeof dataOutput === 'object') {
          logs = [dataOutput]
        }
      }

      // Normalize
      logs = logs.map((log) => {
        let levelName = log.level_display_name || log.LevelDisplayName || ''
        const numericLevel = log.level || log.Level
        if (numericLevel !== undefined && numericLevel !== null) {
          const lvlNum = Number(numericLevel)
          if (lvlNum === 1) levelName = 'Critical'
          else if (lvlNum === 2) levelName = 'Error'
          else if (lvlNum === 3) levelName = 'Warning'
          else if (lvlNum === 4 || lvlNum === 0) levelName = 'Information'
        }
        return {
          message: log.message || '',
          level_display_name: levelName || 'Info',
          time_created: log.time_created || new Date().toISOString(),
        }
      })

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
          current_page: page,
          per_page: limit,
          last_page: Math.ceil(total / limit) || 1,
        },
      }
    } catch (err: any) {
      logger.error(`WinRM getLogs failed for device ${device.id}: ${err.message}`)
      return {
        data: [],
        meta: { total: 0, current_page: page, per_page: limit, last_page: 1 },
      }
    }
  }
}

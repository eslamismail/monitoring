import { runPowershell } from 'winrm-client' // Adjusted path
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'
import { DeviceProtocolService } from '#services/collectors/collector_interface'

export default class WinrmService implements DeviceProtocolService {
  private getOptions(device: Device) {
    if (!device.ipAddress) {
      throw new Error('Device IP address is missing')
    }

    return {
      host: device.ipAddress,
      username: device.winrmUsername ?? '',
      password: device.winrmPassword ?? '',
      port: device.winrmPort ?? 5985,
      useHttps: device.winrmUseHttps ?? false,
      rejectUnauthorized: device.winrmVerifySsl ?? true,
    }
  }

  /** Safely convert value to number */
  private toSafeNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null
    const num = Number(value)
    return Number.isNaN(num) ? null : num
  }

  /** Execute PowerShell */
  private async executePs(device: Device, command: string): Promise<any> {
    const { host, username, password, port, useHttps, rejectUnauthorized } = this.getOptions(device)

    // Sanitize command: remove newlines and extra spaces to prevent breakage with winrm-client's quote wrapping
    const sanitizedCommand = command
      .replace(/\n/g, ' ')
      .replace(/\r/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    try {
      const result = await runPowershell(
        sanitizedCommand,
        host,
        username,
        password,
        port,
        useHttps,
        rejectUnauthorized
      )

      // DEBUG LOG
      const resVal = JSON.stringify(result)
      logger.debug(
        `[WINRM DEBUG] Device ${device.id} raw result: type=${typeof result}, val=${resVal}`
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
      const message = error instanceof Error ? error.message : 'Unknown WinRM error'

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
  public async getUptime(device: Device): Promise<number | null> {
    const info = await this.getSystemInfo(device)
    return info.sysUpTime !== undefined ? Number(info.sysUpTime) : null
  }

  /** System Info */
  public async getSystemInfo(device: Device): Promise<Record<string, any>> {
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
        sysName: result.sysname,
        sysDescr: result.sysdescr,
        sysUpTime: result.sysuptime,
        sysLocation: result.syslocation,
        sysContact: result.syscontact,
      }
    } catch {
      return {}
    }
  }

  /** CPU Load */
  public async getCpuLoad(device: Device): Promise<number | null> {
    const cmd = `
      try {
        $cpu = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter 'Name=''_Total''' -ErrorAction Stop;
        $cpu.PercentProcessorTime;
      } catch {
        try {
          $cpu = Get-CimInstance Win32_Processor -ErrorAction Stop;
          ($cpu | Measure-Object -Property LoadPercentage -Average).Average;
        } catch {
          throw $_.Exception;
        }
      }
    `.trim()

    try {
      const result = await this.executePs(device, cmd)
      const val = this.toSafeNumber(this.ensureObject(result))
      return val
    } catch {
      return null
    }
  }

  /** Memory Usage */
  public async getMemoryUsage(
    device: Device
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
        logger.warn(
          `Invalid memory usage metric for device ${device.id}: result=${JSON.stringify(result)}, rawResult=${JSON.stringify(rawResult)}`
        )
        return null
      }
    } catch (error: any) {
      logger.error(`Memory collection failed for device ${device.id}: ${error.message}`)
      return null
    }
  }

  /** Disk Usage */
  public async getDiskUsage(device: Device): Promise<any[]> {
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
  public async getNetworkInterfaces(device: Device): Promise<any[]> {
    const cmd = `
      $nics = Get-CimInstance Win32_PerfRawData_Tcpip_NetworkInterface;
      $states = Get-NetAdapter | Select-Object Name, Status;
      foreach ($n in $nics) {
        $in = if ($n.BytesReceivedPersec) { [decimal]$n.BytesReceivedPersec } else { [decimal]0 };
        $out = if ($n.BytesSentPersec) { [decimal]$n.BytesSentPersec } else { [decimal]0 };
        $status = 'unknown';
        $match = $states | Where-Object { $_.Name -eq $n.Name };
        if ($match) {
          $status = if ($match.Status -eq 'Up') { 'up' } else { 'down' };
        }
        'NET_DATA|{0}|{1}|{2}|{3}' -f $n.Name, $in, $out, $status;
      }
    `.trim()

    try {
      const rawResult = await this.executePs(device, cmd)
      const results: any[] = []

      if (typeof rawResult === 'string') {
        const lines = rawResult.split('\n').filter((l) => l.includes('NET_DATA|'))
        for (const line of lines) {
          const parts = line.trim().split('|')
          results.push({
            name: parts[1],
            in_octets: Number(parts[2]),
            out_octets: Number(parts[3]),
            status: parts[4] || 'unknown',
          })
        }
      }

      if (results.length > 0) return results

      // Fallback
      const interfaces = this.ensureObject(rawResult)
      const list = Array.isArray(interfaces) ? interfaces : interfaces ? [interfaces] : []
      return list.filter((i: any) => i && typeof i === 'object' && i.name !== undefined)
    } catch {
      return []
    }
  }

  /** Processes - FIXED VERSION */
  public async getProcesses(device: Device): Promise<any[]> {
    const cmd = `
      $procData = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notmatch 'Idle|_Total' };
      $procData | Sort-Object PercentProcessorTime -Descending | Select-Object -First 100 | Select-Object
        @{N='pid';E={$_.IDProcess}},
        @{N='name';E={$_.Name}},
        @{N='cpu_percent';E={$_.PercentProcessorTime}},
        @{N='memory_mb';E={[Math]::Round($_.WorkingSetPrivate / 1MB, 2)}},
        @{N='status';E={'running'}} |
      ConvertTo-Json -Depth 3
    `.trim()

    try {
      const processes = await this.executePs(device, cmd)
      const list = Array.isArray(processes) ? processes : processes ? [processes] : []
      return list.filter((p: any) => p && typeof p === 'object' && p.pid !== undefined)
    } catch {
      return []
    }
  }

  /** Custom query */
  public async executeCustomQuery(device: Device, query: string): Promise<number | null> {
    try {
      return this.toSafeNumber(await this.executePs(device, query))
    } catch {
      return null
    }
  }
}

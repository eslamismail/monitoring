import fs from 'node:fs/promises'
import path from 'node:path'
import { DateTime } from 'luxon'
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'
import { inject } from '@adonisjs/core'
import WinrmService from '#services/winrm_service'
import { AlertOperator } from '../enums/alert_enums.js'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'

@inject()
export default class HeavyLoggingService {
  constructor(private winrm: WinrmService) {}

  /**
   * Triggers a heavy logging session for a device in crisis.
   * Ensures it only runs once per incident using device.lastHeavyLogAt.
   */
  public async trigger(
    device: Device,
    context: { reconstruction_error: number; anomaly_score: number }
  ) {
    const now = DateTime.now()

    // One-shot check: If logged in the last 15 minutes, skip to avoid overhead
    if (device.lastHeavyLogAt && now.diff(device.lastHeavyLogAt, 'minutes').minutes < 15) {
      return
    }

    try {
      logger.info(
        `🚨 [HeavyLogging] Triggered forensic capture for Device ${device.id} (${device.name})`
      )

      const forensicData: any = {
        device_id: device.id,
        device_name: device.name,
        timestamp: now.toISO(),
        ai_context: context,
        system_diagnostics: {},
      }

      if (device.connectionType === 'winrm') {
        forensicData.system_diagnostics = await this.captureWindowsForensics(device)
      } else if (device.connectionType === 'local_agent' || device.connectionType === 'snmp') {
        forensicData.system_diagnostics = await this.captureLocalForensics()
      }

      await this.saveIncidentLog(device, forensicData)

      // ALSO: Create a formal Incident so it appears in the "Heavy Logs" list
      const { default: Alert } = await import('#models/alert')
      const { default: Incident } = await import('#models/incident')
      const { IncidentStatus } = await import('../enums/incident_status.js')

      const aiAlert = await Alert.firstOrCreate(
        { name: 'AI Anomaly Detection' },
        {
          name: 'AI Anomaly Detection',
          metricType: 'ai_anomaly',
          operator: AlertOperator.GT,
          threshold: 0.85,
          severity: 'critical' as any,
          isActive: true,
        }
      )

      await Incident.create({
        alertId: aiAlert.id,
        deviceId: device.id,
        status: IncidentStatus.OPEN,
        severity: 'critical',
        message: `AI Anomaly Detected: Forensic data captured (Score: ${context.anomaly_score})`,
        triggeredValue: context.anomaly_score,
        triggeredAt: now,
      })

      // Update last log timestamp surgically to avoid lock contention with main process
      await db
        .from('devices')
        .where('id', device.id)
        .update({ last_heavy_log_at: now.toFormat('yyyy-MM-dd HH:mm:ss') })
      device.lastHeavyLogAt = now // Update in-memory for consistency

      logger.info(`✅ [HeavyLogging] Forensic data saved for Device ${device.id}`)
    } catch (error) {
      logger.error(
        `❌ [HeavyLogging] Failed forensic capture for Device ${device.id}: ${error.message}`
      )
    }
  }

  /**
   * Captures deep Windows forensics via WinRM/PowerShell
   */
  private async captureWindowsForensics(device: Device) {
    const commands = {
      processes: `
        Get-CimInstance Win32_Process | Sort-Object -Descending @{Expression={$_.WorkingSetSize + $_.KernelModeTime + $_.UserModeTime}} | 
        Select-Object -First 10 ProcessId, Name, @{N='CommandLine';E={$_.CommandLine}}, @{N='MemoryMB';E={[Math]::Round($_.WorkingSetSize / 1MB, 2)}} | 
        ConvertTo-Json
      `,
      logs: `
        Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents 100 | 
        Select-Object TimeCreated, Id, LevelDisplayName, Message | 
        ConvertTo-Json
      `,
      network: `
        Get-NetTCPConnection -State Established | 
        Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, State | 
        Select-Object -First 50 | 
        ConvertTo-Json
      `,
    }

    const [processes, logs, network] = await Promise.all([
      this.winrm.executeForensicQuery(device as any, commands.processes).catch(() => []),
      this.winrm.executeForensicQuery(device as any, commands.logs).catch(() => []),
      this.winrm.executeForensicQuery(device as any, commands.network).catch(() => []),
    ])

    return {
      source: 'Windows_WinRM',
      processes: this.safeParse(processes),
      system_logs: this.safeParse(logs),
      active_connections: this.safeParse(network),
    }
  }

  /**
   * Captures local forensics (for the monitoring server itself)
   */
  private async captureLocalForensics() {
    const { exec } = await import('node:child_process')
    const util = await import('node:util')
    const execPromise = util.promisify(exec)

    const isWindows = process.platform === 'win32'
    const forensics: any = {
      source: `Local_${process.platform}`,
      timestamp: new Date().toISOString(),
    }

    try {
      if (isWindows) {
        const proc = await execPromise('tasklist /v /fo csv')
        forensics.processes = proc.stdout
      } else {
        const proc = await execPromise('ps aux --sort=-%cpu | head -n 10')
        const net = await execPromise('ss -tunlp | head -n 20')
        forensics.processes = proc.stdout
        forensics.network = net.stdout
      }
    } catch (e) {
      forensics.error = e.message
    }

    return forensics
  }

  private async saveIncidentLog(device: Device, data: any) {
    const dir = app.makePath('storage/logs/incidents')
    await fs.mkdir(dir, { recursive: true })

    const filename = `device_${device.id}_${Date.now()}.json`
    const filePath = path.join(dir, filename)

    await fs.writeFile(filePath, JSON.stringify(data, null, 2))
  }

  private safeParse(data: any) {
    if (typeof data === 'string') {
      try {
        return JSON.parse(data)
      } catch {
        return data
      }
    }
    return data
  }
}

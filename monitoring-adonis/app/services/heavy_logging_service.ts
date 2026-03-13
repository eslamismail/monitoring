import fs from 'node:fs/promises'
import path from 'node:path'
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'

import Device from '#models/device'
import Alert from '#models/alert'
import Incident from '#models/incident'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import BroadcastService from '#services/broadcast_service'

import { AlertOperator, AlertSeverity } from '../enums/alert_enums.js'
import { IncidentStatus } from '../enums/incident_status.js'

@inject()
export default class HeavyLoggingService {
  constructor(
    private winrm: WinrmService,
    private agent: AgentService,
    private broadcast: BroadcastService
  ) {}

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
        forensicData.system_diagnostics = await this.winrm.getForensicDiagnostics(device)
      } else if (device.connectionType === 'local_agent') {
        forensicData.system_diagnostics = await this.captureAgentForensics(device)
      } else if (device.connectionType === 'snmp') {
        // Fallback for SNMP or others
        forensicData.system_diagnostics = await this.captureLocalForensics()
      }

      await this.saveIncidentLog(device, forensicData)

      // Create a formal AI Anomaly Incident
      const incident = await this.ensureAiIncident(device, context.anomaly_score)

      // Update last log timestamp surgically to avoid lock contention with main process
      await db
        .from('devices')
        .where('id', device.id)
        .update({ last_heavy_log_at: now.toFormat('yyyy-MM-dd HH:mm:ss') })
      device.lastHeavyLogAt = now // Update in-memory for consistency

      // Broadcast the heavy log event
      await this.broadcast.emit('ai_insights', 'ai_insights.heavy_log', {
        device_id: device.id,
        device_name: device.name,
        incident_id: incident.id,
        anomaly_score: context.anomaly_score,
      })

      // Emit to dashboard room
      this.broadcast.emit('dashboard', 'alert.triggered', {
        incident_id: incident.id,
        device_id: incident.deviceId,
        device_name: device.name,
        severity: incident.severity,
        message: incident.message,
        status: incident.status,
        triggered_at: incident.triggeredAt.toISO(),
      })

      logger.info(`✅ [HeavyLogging] Forensic data saved for Device ${device.id}`)
    } catch (error) {
      logger.error(
        `❌ [HeavyLogging] Failed forensic capture for Device ${device.id}: ${error.message}`
      )
    }
  }

  /**
   * Captures forensics via the Remote Agent.
   */
  private async captureAgentForensics(device: Device) {
    logger.info(`🌐 [HeavyLogging] Fetching remote diagnostics for Device ${device.id}`)
    const data = await this.agent.getProcesses(device)

    // Normalize agent data to match the standard forensic structure
    // AgentService.getProcesses already returns an array of {pid, name, cpu_percent, memory, status, user}
    const normalizedProcesses = data.map((p: any) => ({
      ProcessId: p.pid,
      Name: p.name,
      MemoryMB: p.memory?.rss ? Math.round(p.memory.rss / 1024 / 1024) : 0,
      CommandLine: p.user || 'N/A',
      Status: p.status,
    }))

    return {
      source: 'Remote_Agent',
      processes: normalizedProcesses,
      system_info: await this.agent.getSystemInfo(device),
      network: await this.agent.getNetworkInterfaces(device),
    }
  }

  /**
   * Captures local forensics (Fallback for local server)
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

  /**
   * Deletes all heavy logs (forensic sessions) for a specific device.
   */
  public async deleteLogs(deviceId: number) {
    const dir = app.makePath('storage/logs/incidents')
    try {
      if (
        !(await fs
          .access(dir)
          .then(() => true)
          .catch(() => false))
      ) {
        return
      }

      const files = await fs.readdir(dir)
      const prefix = `device_${deviceId}_`

      for (const file of files) {
        if (file.startsWith(prefix)) {
          await fs
            .unlink(path.join(dir, file))
            .catch((err) =>
              logger.error(`[HeavyLogging] Failed to delete log file ${file}: ${err.message}`)
            )
        }
      }
      logger.info(`[HeavyLogging] Cleaned up forensic logs for Device ${deviceId}`)
    } catch (error) {
      logger.error(
        `[HeavyLogging] Error during log cleanup for Device ${deviceId}: ${error.message}`
      )
    }
  }

  // ==========================================
  // STORE FUNCTIONS (Database & State Persistence)
  // ==========================================

  /**
   * Ensures an AI Anomaly alert exists and creates a new incident.
   */
  private async ensureAiIncident(device: Device, anomalyScore: number) {
    const aiAlert = await Alert.firstOrCreate(
      { name: 'AI Anomaly Detection' },
      {
        name: 'AI Anomaly Detection',
        metricType: 'ai_anomaly',
        operator: AlertOperator.GT,
        threshold: 0.85,
        severity: AlertSeverity.CRITICAL,
        isActive: true,
      }
    )

    return await Incident.create({
      alertId: aiAlert.id,
      deviceId: device.id,
      userId: device.userId,
      status: IncidentStatus.OPEN,
      severity: AlertSeverity.CRITICAL,
      message: `AI Anomaly Detected: Forensic data captured (Score: ${anomalyScore})`,
      triggeredValue: anomalyScore,
      triggeredAt: DateTime.now(),
    })
  }
}

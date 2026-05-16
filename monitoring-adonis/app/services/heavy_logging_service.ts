import { writeFile, unlink, access, readdir } from 'node:fs/promises'
import path from 'node:path'
import { DateTime } from 'luxon'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'

import Device from '#models/device'
import Alert from '#models/alert'
import Incident from '#models/incident'
import WinrmService from '#services/winrm_service'
import AgentService from '#services/agent_service'
import SnmpService from '#services/snmp_service'
// import BroadcastService from '#services/broadcast_service'
import StorageService from '#services/storage_service'
import AlertEngineService from '#services/alert_engine_service'

import { AlertOperator, AlertSeverity } from '../enums/alert_enums.js'
import { IncidentStatus } from '../enums/incident_status.js'
import { MetricType } from '../enums/metric_type.js'

@inject()
export default class HeavyLoggingService {
  constructor(
    private winrm: WinrmService,
    private agent: AgentService,
    private snmp: SnmpService,
    private storage: StorageService,
    private alertEngine: AlertEngineService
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
    if (device.last_heavy_log_at && now.diff(device.last_heavy_log_at, 'minutes').minutes < 15) {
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

      if (device.connection_type === 'winrm') {
        forensicData.system_diagnostics = await this.winrm.getForensicDiagnostics(device)
      } else if (device.connection_type === 'local_agent') {
        forensicData.system_diagnostics = await this.captureAgentForensics(device)
      } else if (device.connection_type === 'snmp') {
        forensicData.system_diagnostics = await this.snmp.getForensicDiagnostics(device)
      }

      await this.saveIncidentLog(device, forensicData)

      // Create a formal AI Anomaly Incident
      const incident = await this.ensureAiIncident(device, context.anomaly_score)

      // Update last log timestamp surgically to avoid lock contention with main process
      await db
        .from('devices')
        .where('id', device.id)
        .update({ last_heavy_log_at: now.toFormat('yyyy-MM-dd HH:mm:ss') })
      device.last_heavy_log_at = now // Update in-memory for consistency

      // Broadcast the heavy log event
      if (device.user_id) {
        const BroadcastService = (await import('#services/broadcast_service')).default
        const broadcast = await app.container.make(BroadcastService)

        await broadcast.emitToUser(device.user_id, 'ai_insights.heavy_log', {
          device_id: device.id,
          device_name: device.name,
          incident_id: incident.id,
          anomaly_score: context.anomaly_score,
        })

        await broadcast.emitToUser(device.user_id, 'alert.triggered', {
          incident_id: incident.id,
          device_id: incident.device_id,
          device_name: device.name,
          severity: incident.severity,
          message: incident.message,
          status: incident.status,
          triggered_at: incident.triggered_at.toISO(),
        })
      }

      logger.info(`✅ [HeavyLogging] Captured forensics for Device ${device.id}`)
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
    logger.debug(`🌐 [HeavyLogging] Fetching remote diagnostics for Device ${device.id}`)
    const data = await this.agent.getProcesses(device)

    // Normalize agent data to match the standard forensic structure
    // AgentService.getProcesses already returns an array of {pid, name, cpu_percent, memory, status, user}
    const normalizedProcesses = data.map((p: any) => ({
      process_id: p.pid,
      name: p.name,
      memory_mb: p.memory || 0,
      cpu_percent: p.cpu_percent || 0, // New field for the analyzer
      command_line: p.user || 'N/A',
      status: p.status,
    }))

    return {
      source: 'Remote_Agent',
      processes: normalizedProcesses,
      system_info: await this.agent.getSystemInfo(device),
      system_logs: await this.agent.getLogs(device),
      network: await this.agent.getNetworkInterfaces(device),
      active_connections: await this.agent.getNetworkConnections(device),
    }
  }

  /**
   * Captures local forensics (Fallback for local server)
   */

  private async saveIncidentLog(device: Device, data: any) {
    const dir = this.storage.getIncidentLogsPath()
    await this.storage.ensureDir(dir)

    const filename = `device_${device.id}_${Date.now()}.json`
    const filePath = path.join(dir, filename)

    await writeFile(filePath, JSON.stringify(data, null, 2))
  }

  /**
   * Deletes all heavy logs (forensic sessions) for a specific device.
   */
  public async deleteLogs(deviceId: number) {
    const dir = this.storage.getIncidentLogsPath()
    try {
      if (
        !(await access(dir)
          .then(() => true)
          .catch(() => false))
      ) {
        return
      }

      const files = await readdir(dir)
      const prefix = `device_${deviceId}_`

      for (const file of files) {
        if (file.startsWith(prefix)) {
          await unlink(path.join(dir, file)).catch((err) =>
            logger.error(`[HeavyLogging] Failed to delete log file ${file}: ${err.message}`)
          )
        }
      }
      logger.debug(`[HeavyLogging] Cleaned up forensic logs for Device ${deviceId}`)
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
   * Per-user AI anomaly alert plus at most one open incident per device (matches ML alert rules).
   */
  private async ensureAiIncident(device: Device, anomalyScore: number) {
    if (device.user_id == null) {
      throw new Error(`Device ${device.id} has no user_id; cannot record AI incident`)
    }

    // Atomic firstOrCreate to prevent duplicates during race conditions
    let aiAlert: Alert
    try {
      aiAlert = await Alert.firstOrCreate(
        {
          user_id: null,
          metric_type: MetricType.AI_ANOMALY,
        },
        {
          name: 'AI Anomaly Detector',
          operator: AlertOperator.GT,
          threshold: 0.8,
          severity: AlertSeverity.WARNING,
          is_active: true,
        }
      )
    } catch (error) {
      // In case of a very tight race where firstOrCreate still fails the unique constraint
      aiAlert = await Alert.query()
        .whereNull('user_id')
        .where('metric_type', MetricType.AI_ANOMALY)
        .firstOrFail()
    }

    const existing = await Incident.query()
      .where('alert_id', aiAlert.id)
      .where('device_id', device.id)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .first()

    if (existing) {
      return existing
    }

    const message = `AI Anomaly Detected: Forensic data captured (Score: ${anomalyScore})`
    const incident = await this.alertEngine.createIncident(
      aiAlert,
      anomalyScore,
      device,
      'AI',
      message
    )

    await this.alertEngine.emitIncidentNotifications(incident, device, aiAlert)

    return incident
  }
}

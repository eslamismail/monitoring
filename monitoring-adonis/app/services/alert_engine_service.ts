import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import Device from '#models/device'
import Alert, { AlertSeverity } from '#models/alert'
import Incident, { IncidentStatus } from '#models/incident'
import ws from '#services/ws_service'
import logger from '@adonisjs/core/services/logger'
import nodemailer from 'nodemailer'
import SettingsService from '#services/settings_service'

@inject()
export default class AlertEngineService {
  constructor(private settingsService: SettingsService) {}

  async evaluateDevice(device: Device, metrics: any[]): Promise<void> {
    // Fetch device-specific + global alerts
    const alerts = await Alert.query()
      .where((query) => {
        query.where('device_id', device.id).orWhereNull('device_id')
      })
      .andWhere('is_active', true)

    // Build keyed metric lookup
    const metricValues: Record<string, number> = {}
    for (const m of metrics) {
      const key = m.identifier ? `${m.metricType}:${m.identifier}` : m.metricType
      metricValues[key] = Number(m.value)
    }

    for (const alert of alerts) {
      if (alert.identifier) {
        const key = `${alert.metricType}:${alert.identifier}`
        if (key in metricValues) {
          await this.checkAlert(alert, metricValues[key], device)
        }
      } else {
        // Wildcard or exact metric (like offline without an identifier)
        for (const [k, v] of Object.entries(metricValues)) {
          // It's a match if the key IS exactly the metricType (e.g. 'offline' === 'offline')
          // OR if it starts with metricType: (e.g. 'disk:C:' starts with 'disk:')
          if (k === alert.metricType || k.startsWith(`${alert.metricType}:`)) {
            await this.checkAlert(alert, v, device)
          }
        }
      }
    }

    await this.updateDeviceStatus(device)
  }

  private async checkAlert(alert: Alert, value: number, device: Device): Promise<void> {
    if (alert.evaluate(value)) {
      const existing = await Incident.query()
        .where('alert_id', alert.id)
        .where('device_id', device.id)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .first()

      if (!existing) {
        const incident = await this.createIncident(alert, value, device)
        // Emit to 'alerts' room so all authenticated clients receive the notification
        this.emitWs('alerts', 'alert.triggered', {
          incident_id: incident.id,
          device_id: incident.deviceId,
          device_name: device.name,
          severity: incident.severity,
          message: incident.message,
          status: incident.status,
          triggered_at: incident.triggeredAt.toISO(),
        })

        // Fire email notification asynchronously
        this.sendEmailNotification(incident, device).catch((err) =>
          logger.error(`Failed to trigger email notification: ${err.message}`)
        )
      }
    } else {
      // Auto-resolve open incidents for this alert+device
      await Incident.query()
        .where('alert_id', alert.id)
        .where('device_id', device.id)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .update({
          status: IncidentStatus.RESOLVED,
          resolvedAt: DateTime.now(),
          notes: 'Auto-resolved: condition cleared',
        })
    }
  }

  async createIncident(alert: Alert, triggeredValue: number, device: Device): Promise<Incident> {
    const message = this.buildMessage(alert, triggeredValue)
    const incident = await Incident.create({
      alertId: alert.id,
      deviceId: device.id,
      status: IncidentStatus.OPEN,
      severity: alert.severity as any,
      message,
      triggeredValue,
      triggeredAt: DateTime.now(),
    })

    logger.info(
      `Alert triggered — alert=${alert.id} device=${device.id} incident=${incident.id} value=${triggeredValue}`
    )
    return incident
  }

  private async updateDeviceStatus(device: Device): Promise<void> {
    const criticalIncidents = await Incident.query()
      .where('device_id', device.id)
      .where('severity', AlertSeverity.CRITICAL)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .where('message', '!=', 'Device went offline')
      .count('* as total')

    const hasCritical = Number(criticalIncidents[0].$extras.total) > 0

    const warningIncidents = await Incident.query()
      .where('device_id', device.id)
      .where('severity', AlertSeverity.WARNING)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .where('message', '!=', 'Device went offline')
      .count('* as total')

    const hasWarning = !hasCritical && Number(warningIncidents[0].$extras.total) > 0

    let newStatus = device.status
    if (hasCritical) newStatus = 'critical'
    else if (hasWarning) newStatus = 'warning'
    else if (device.status !== 'offline') newStatus = 'online'

    if (newStatus !== device.status) {
      device.status = newStatus as any
      await device.save()
    }
  }

  private buildMessage(alert: Alert, value: number): string {
    if (alert.metricType === 'offline') {
      return value === 1 ? 'Device went offline' : 'Device connectivity restored'
    }

    const opText: Record<string, string> = {
      gt: 'exceeded',
      gte: 'reached or exceeded',
      lt: 'dropped below',
      lte: 'is at or below',
      eq: 'equals',
    }
    const metricName = alert.metricType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    const identifierPart = alert.identifier ? ` (${alert.identifier})` : ''

    let thresholdStr = Number(alert.threshold).toFixed(2) + '%'
    let valueStr = value.toFixed(2) + '%'
    if (alert.metricType === 'uptime') {
      const formatUptime = (mins: number) => {
        if (mins >= 60) {
          return `${(mins / 60).toFixed(2)} hours`
        }
        return `${mins.toFixed(0)} minutes`
      }
      thresholdStr = formatUptime(Number(alert.threshold))
      valueStr = formatUptime(value / 60)
    }

    return `${metricName}${identifierPart} ${opText[alert.operator] ?? 'triggered'} threshold: current value ${valueStr}, threshold ${thresholdStr}`
  }

  private async sendEmailNotification(incident: Incident, device: Device) {
    // Check if email notifications are enabled in settings
    const emailEnabled = await this.settingsService.get<boolean>('email_notifications', false)
    if (!emailEnabled) {
      logger.info('Email notifications disabled in settings, skipping.')
      return
    }

    if (
      incident.severity !== AlertSeverity.CRITICAL &&
      incident.severity !== AlertSeverity.WARNING
    ) {
      return
    }

    // Read SMTP configuration from DB settings
    const smtpHost = await this.settingsService.get<string>('smtp_host', '')
    if (!smtpHost) {
      logger.warn('SMTP host not configured in settings, skipping email notification.')
      return
    }

    const smtpPort = await this.settingsService.get<number>('smtp_port', 587)
    const smtpUsername = await this.settingsService.get<string>('smtp_username', '')
    const smtpPassword = await this.settingsService.get<string>('smtp_password', '')
    const smtpSecure = await this.settingsService.get<boolean>('smtp_secure', false)
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost'
    )

    const adminEmail = await this.settingsService.get<string>(
      'notification_email',
      process.env.ADMIN_EMAIL || 'admin@localhost'
    )

    const transport = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: smtpUsername && smtpPassword ? { user: smtpUsername, pass: smtpPassword } : undefined,
    })

    await transport.sendMail({
      from: fromAddress,
      to: adminEmail,
      subject: `[${incident.severity.toUpperCase()}] Device Alert: ${device.name}`,
      html: `
        <div style="font-family: sans-serif; padding: 20px;">
          <h2 style="color: ${incident.severity === AlertSeverity.CRITICAL ? '#dc2626' : '#d97706'}">
            New Alert Triggered
          </h2>
          <p><strong>Device:</strong> ${device.name} (${device.ipAddress})</p>
          <p><strong>Severity:</strong> ${incident.severity.toUpperCase()}</p>
          <p><strong>Message:</strong> ${incident.message}</p>
          <p><strong>Time:</strong> ${incident.triggeredAt.toISO()}</p>
          <hr />
          <p><small>This is an automated message from your SNMP Monitoring Platform.</small></p>
        </div>
      `,
    })

    logger.info(`Email sent to ${adminEmail} for incident ${incident.id}`)
  }

  private async emitWs(room: string, event: string, payload: any) {
    const app = await import('@adonisjs/core/services/app').then((m) => m.default)
    const isBackgroundJob = app.getEnvironment() !== 'web'

    if (isBackgroundJob) {
      try {
        await fetch('http://localhost:3333/api/internal/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room, event, payload }),
        })
      } catch (err: any) {
        logger.error(`IPC Broadcast Failed: ${err.message}`)
      }
    } else {
      ws.io?.to(room).emit(event, payload)
    }
  }
}

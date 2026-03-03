import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import Device from '#models/device'
import Alert from '#models/alert'
import { AlertSeverity } from '../enums/alert_enums.js'
import Incident from '#models/incident'
import { IncidentStatus } from '../enums/incident_status.js'
import BroadcastService from '#services/broadcast_service'
import MailService from '#services/mail_service'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class AlertEngineService {
  constructor(
    private broadcastService: BroadcastService,
    private mailService: MailService
  ) {}

  /**
   * Evaluate all active alerts for a device against the latest collected metrics.
   */
  async evaluateDevice(device: Device, metrics: any[]): Promise<void> {
    // Fetch device-specific + global alerts
    const alertModule = await import('#models/alert')
    const AlertModel = alertModule.default
    if (!AlertModel) {
      throw new Error(
        `AlertModel is undefined! Module keys: ${Object.keys(alertModule).join(', ')}`
      )
    }
    const alerts = await AlertModel.query()
      .where((query: any) => {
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
          if (k === alert.metricType || k.startsWith(`${alert.metricType}:`)) {
            await this.checkAlert(alert, v, device)
          }
        }
      }
    }

    await this.updateDeviceStatus(device)
  }

  /**
   * Check whether a single alert condition is met and create/resolve incidents accordingly.
   */
  private async checkAlert(alert: Alert, value: number, device: Device): Promise<void> {
    if (alert.evaluate(value)) {
      const { default: IncidentModel } = await import('#models/incident')
      const existing = await IncidentModel.query()
        .where('alert_id', alert.id)
        .where('device_id', device.id)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .first()

      if (!existing) {
        const incident = await this.createIncident(alert, value, device)

        const alertPayload = {
          incident_id: incident.id,
          device_id: incident.deviceId,
          device_name: device.name,
          severity: incident.severity,
          message: incident.message,
          status: incident.status,
          triggered_at: incident.triggeredAt.toISO(),
        }

        // Emit to 'alerts' room so all authenticated clients receive the notification
        this.broadcastService.emit('alerts', 'alert.triggered', alertPayload)
        // Also emit to 'dashboard' room so the dashboard incident list updates in realtime
        this.broadcastService.emit('dashboard', 'alert.triggered', alertPayload)

        // Fire email notification asynchronously
        this.mailService
          .sendAlertNotification(incident, device)
          .catch((err) => logger.error(`Failed to trigger email notification: ${err.message}`))
      }
    } else {
      // Auto-resolve open incidents for this alert+device
      const { default: IncidentModel } = await import('#models/incident')
      await IncidentModel.query()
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

  /**
   * Create a new incident record for a triggered alert.
   */
  async createIncident(alert: Alert, triggeredValue: number, device: Device): Promise<Incident> {
    const { default: IncidentModel } = await import('#models/incident')
    const message = this.buildMessage(alert, triggeredValue)
    const incident = await IncidentModel.create({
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

  /**
   * Update device status based on active incidents.
   */
  private async updateDeviceStatus(device: Device): Promise<void> {
    const { default: IncidentModel } = await import('#models/incident')
    const criticalIncidents = await IncidentModel.query()
      .where('device_id', device.id)
      .where('severity', AlertSeverity.CRITICAL)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
      .where('message', '!=', 'Device went offline')
      .count('* as total')

    const hasCritical = Number(criticalIncidents[0].$extras.total) > 0

    const warningIncidents = await IncidentModel.query()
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

  /**
   * Build a human-readable alert message.
   */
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
}

import { inject } from '@adonisjs/core'
import Device from '#models/device'
import Alert, { AlertSeverity } from '#models/alert'
import Incident, { IncidentStatus } from '#models/incident'
import ws from '#services/ws_service'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class AlertEngineService {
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
        // Wildcard: match all metrics of this type
        for (const [k, v] of Object.entries(metricValues)) {
          if (k.startsWith(alert.metricType)) {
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
        // Emit via WebSocket
        ws.io?.to('dashboard').emit('alert.triggered', {
          incident_id: incident.id,
          device_id: incident.deviceId,
          device_name: device.name,
          severity: incident.severity,
          message: incident.message,
          status: incident.status,
          triggered_at: incident.triggeredAt.toISO(),
        })
        ws.io?.to('alerts').emit('alert.triggered', {
          incident_id: incident.id,
          device_id: incident.deviceId,
          severity: incident.severity,
        })
      }
    } else {
      // Auto-resolve open incidents for this alert+device
      await Incident.query()
        .where('alert_id', alert.id)
        .where('device_id', device.id)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
        .update({
          status: IncidentStatus.RESOLVED,
          resolvedAt: new Date() as any,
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
      triggeredAt: new Date() as any,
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
      .count('* as total')

    const hasCritical = Number(criticalIncidents[0].$extras.total) > 0

    const warningIncidents = await Incident.query()
      .where('device_id', device.id)
      .where('severity', AlertSeverity.WARNING)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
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
    const opText: Record<string, string> = {
      gt: 'exceeded',
      gte: 'reached or exceeded',
      lt: 'dropped below',
      lte: 'is at or below',
      eq: 'equals',
    }
    const metricName = alert.metricType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    const identifierPart = alert.identifier ? ` (${alert.identifier})` : ''
    return `${metricName}${identifierPart} ${opText[alert.operator] ?? 'triggered'} threshold: current value ${value.toFixed(2)}, threshold ${Number(alert.threshold).toFixed(2)}`
  }
}

import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import Device from '#models/device'
import Alert from '#models/alert'
import { AlertSeverity } from '../enums/alert_enums.js'
import Incident from '#models/incident'
import { IncidentStatus } from '../enums/incident_status.js'
import BroadcastService from '#services/broadcast_service'
import MailService from '#services/mail_service'
import { DeviceStatus } from '../enums/device_status.js'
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
    const alerts = await Alert.query().where('user_id', device.user_id!).andWhere('is_active', true)

    // Build keyed metric lookup
    const metricValues: Record<string, number> = {}
    for (const m of metrics) {
      const key = m.identifier ? `${m.metric_type}:${m.identifier}` : m.metric_type
      metricValues[key] = Number(m.value)
    }

    for (const alert of alerts) {
      if (alert.identifier) {
        const key = `${alert.metric_type}:${alert.identifier}`
        if (key in metricValues) {
          await this.checkAlert(alert, metricValues[key], device, metricValues)
        }
      } else {
        // Wildcard or exact metric (like offline without an identifier)
        for (const [k, v] of Object.entries(metricValues)) {
          if (k === alert.metric_type || k.startsWith(`${alert.metric_type}:`)) {
            await this.checkAlert(alert, v, device, metricValues)
          }
        }
      }
    }

    await this.updateDeviceStatus(device)
  }

  /**
   * Check whether a single alert condition is met and create/resolve incidents accordingly.
   */
  private async checkAlert(
    alert: Alert,
    value: number,
    device: Device,
    allMetricValues: Record<string, number> = {}
  ): Promise<void> {
    if (alert.evaluate(value)) {
      await this.triggerAlert(alert, value, device)
    } else {
      // Before auto-resolving, verify that NO other metric matching this alert
      // is still above the threshold. For example: disk:/dev/sda may be fine, but
      // disk:/dev/sdb might still exceed the limit — in which case we must NOT resolve.
      const anyStillTriggered = Object.entries(allMetricValues).some(([k, v]) => {
        const matches = alert.identifier
          ? k === `${alert.metric_type}:${alert.identifier}`
          : k === alert.metric_type || k.startsWith(`${alert.metric_type}:`)
        return matches && alert.evaluate(v)
      })

      if (anyStillTriggered) {
        logger.info(
          `Skipping auto-resolve for alert=${alert.id} device=${device.id} — another metric value still triggers the condition`
        )
        return
      }

      // Auto-resolve only the PARENT incidents for this alert+device when condition clears.
      // Children are bulk-updated inline without separate broadcasts.
      const openParents = await Incident.query()
        .where('alert_id', alert.id)
        .where('device_id', device.id)
        .whereNull('parent_id')
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])

      for (const inc of openParents) {
        inc.status = IncidentStatus.RESOLVED
        inc.resolved_at = DateTime.now()
        inc.notes = 'Auto-resolved: condition cleared'
        await inc.save()

        // Cascade resolve to all children of this parent
        await Incident.query()
          .where('parent_id', inc.id)
          .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
          .update({
            status: IncidentStatus.RESOLVED,
            resolved_at: DateTime.now().toJSDate(),
            notes: 'Auto-resolved: condition cleared',
          })

        const globalStats = await this.getIncidentStats(null)
        if (device.user_id != null) {
          const stats = await this.getIncidentStats(device.user_id)
          await this.broadcastService.emitToUser(device.user_id, 'incident.updated', {
            incident_id: inc.id,
            status: inc.status,
            device_id: inc.device_id,
            user_id: device.user_id,
            stats,
          })
        }
        await this.broadcastService.emit('room:admin', 'incident.updated', {
          incident_id: inc.id,
          status: inc.status,
          device_id: inc.device_id,
          user_id: device.user_id,
          stats: globalStats,
        })

        logger.info(
          `Auto-resolved incident ${inc.id} (and its children) for alert=${alert.id} device=${device.id}`
        )
      }
    }
  }

  /**
   * Trigger an alert incident.
   * - If a parent already exists for this alert+device (any status), attach as a child.
   * - Only create a new parent if NO parent has ever been created for this alert+device.
   * This mirrors the migration: first record = parent, ALL subsequent = children.
   */
  public async triggerAlert(
    alert: Alert,
    value: number,
    device: Device,
    source?: string,
    customMessage?: string
  ): Promise<Incident | null> {
    // Find the existing parent for this alert+device (regardless of status)
    const parent = await Incident.query()
      .where('alert_id', alert.id)
      .where('device_id', device.id)
      .whereNull('parent_id')
      .orderBy('id', 'asc')
      .first()

    if (parent) {
      // Always attach as a child under the existing parent
      const child = await this.createIncident(
        alert,
        value,
        device,
        source,
        customMessage,
        parent.id
      )

      // Keep the parent status in sync: if it was resolved, re-open it
      const wasResolved = parent.status === IncidentStatus.RESOLVED
      if (wasResolved) {
        parent.status = IncidentStatus.OPEN
        parent.resolved_at = null as any
        parent.notes = null as any
      }

      // Update parent to reflect the latest occurrence
      parent.triggered_at = child.triggered_at
      parent.triggered_value = child.triggered_value
      parent.message = child.message
      await parent.save()

      if (wasResolved) {
        await this.emitIncidentNotifications(parent, device, alert)
      } else {
        const globalStats = await this.getIncidentStats(null)
        if (device.user_id) {
          const stats = await this.getIncidentStats(device.user_id)
          await this.broadcastService.emitToUser(device.user_id, 'incident.updated', {
            incident_id: parent.id,
            status: parent.status,
            device_id: parent.device_id,
            user_id: device.user_id,
            stats,
          })
        }
        await this.broadcastService.emit('room:admin', 'incident.updated', {
          incident_id: parent.id,
          status: parent.status,
          device_id: parent.device_id,
          user_id: device.user_id,
          stats: globalStats,
        })
      }
      return child
    }

    // No parent exists at all — this is the very first incident for this alert+device
    const incident = await this.createIncident(alert, value, device, source, customMessage)
    await this.emitIncidentNotifications(incident, device, alert)
    return incident
  }

  /**
   * Send WebSocket broadcasts and trigger email notifications for an incident.
   */
  public async emitIncidentNotifications(incident: Incident, device: Device, alert: Alert) {
    const alertPayload = {
      incident_id: incident.id,
      device_id: incident.device_id,
      device_name: device.name,
      severity: incident.severity,
      message: incident.message,
      status: incident.status,
      metric_type: alert.metric_type,
      triggered_at: incident.triggered_at.toISO(),
    }

    if (device.user_id) {
      await this.broadcastService.emitToUser(device.user_id, 'alert.triggered', alertPayload)
    }
    await this.broadcastService.emit('room:admin', 'alert.triggered', alertPayload)

    // Fire email notification asynchronously
    this.mailService
      .sendAlertNotification(incident, device)
      .catch((err) =>
        logger.error(
          `Failed to trigger email notification for incident ${incident.id} on device ${device.id}: ${err.message}`
        )
      )

    const globalStats = await this.getIncidentStats(null)
    if (device.user_id) {
      const stats = await this.getIncidentStats(device.user_id)
      await this.broadcastService.emitToUser(device.user_id, 'incident.updated', {
        incident_id: incident.id,
        status: incident.status,
        device_id: incident.device_id,
        user_id: device.user_id,
        stats,
      })
    }
    await this.broadcastService.emit('room:admin', 'incident.updated', {
      incident_id: incident.id,
      status: incident.status,
      device_id: incident.device_id,
      user_id: device.user_id,
      stats: globalStats,
    })
  }

  /**
   * Create a new incident record for a triggered alert.
   */
  async createIncident(
    alert: Alert,
    triggeredValue: number,
    device: Device,
    source?: string,
    customMessage?: string,
    parentId?: number
  ): Promise<Incident> {
    const message = customMessage || this.buildMessage(alert, triggeredValue)
    const incident = await Incident.create({
      alert_id: alert.id,
      device_id: device.id,
      user_id: device.user_id,
      status: IncidentStatus.OPEN,
      severity: alert.severity as any,
      message,
      triggered_value: triggeredValue,
      triggered_at: DateTime.now(),
      source: source || 'system',
      parent_id: parentId || null,
    })

    logger.info(
      `Alert triggered — alert=${alert.id} device=${device.id} incident=${incident.id} value=${triggeredValue} parent=${parentId || 'none'}`
    )
    return incident
  }

  /**
   * Update device status based on active incidents.
   */
  public async updateDeviceStatus(device: Device): Promise<void> {
    const criticalIncidents = await Incident.query()
      .where('device_id', device.id)
      .whereNull('parent_id')
      .where('severity', AlertSeverity.CRITICAL)
      .whereIn('status', [IncidentStatus.OPEN])
      .where('message', '!=', 'Device went offline')
      .count('* as total')

    const hasCritical = Number(criticalIncidents[0].$extras.total) > 0

    const warningIncidents = await Incident.query()
      .where('device_id', device.id)
      .whereNull('parent_id')
      .where('severity', AlertSeverity.WARNING)
      .whereIn('status', [IncidentStatus.OPEN])
      .where('message', '!=', 'Device went offline')
      .count('* as total')

    const hasWarning = !hasCritical && Number(warningIncidents[0].$extras.total) > 0

    let newStatus = device.status
    if (hasCritical) newStatus = DeviceStatus.CRITICAL
    else if (hasWarning) newStatus = DeviceStatus.WARNING
    else if (device.status !== DeviceStatus.OFFLINE && device.status !== DeviceStatus.DISABLED)
      newStatus = DeviceStatus.ONLINE

    if (newStatus !== device.status) {
      device.status = newStatus as any
      await device.save()
    }
  }

  /**
   * Build a human-readable alert message.
   */
  private buildMessage(alert: Alert, value: number): string {
    if (alert.metric_type === 'offline') {
      return value === 1 ? 'Device went offline' : 'Device connectivity restored'
    }

    if (alert.metric_type === 'ai_anomaly') {
      return alert.name || `AI Anomaly detected: pattern shift ${Math.round(value * 100)}%`
    }

    const opText: Record<string, string> = {
      gt: 'exceeded',
      lt: 'dropped below',
      gte: 'reached or exceeded',
      lte: 'is at or below',
      eq: 'equals',
    }
    const metricName = alert.metric_type
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c: string) => c.toUpperCase())
    const identifierPart = alert.identifier ? ` (${alert.identifier})` : ''

    let thresholdStr = Number(alert.threshold).toFixed(2) + '%'
    let valueStr = value.toFixed(2) + '%'
    if (alert.metric_type === 'uptime') {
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

  /**
   * Get incident stats for broadcasting (matches IncidentsService.getStats format).
   */
  private async getIncidentStats(userId?: number | null) {
    const qbOpen = Incident.query().whereNull('parent_id').where('status', IncidentStatus.OPEN)
    const qbAck = Incident.query()
      .whereNull('parent_id')
      .where('status', IncidentStatus.ACKNOWLEDGED)
    const qbResolved = Incident.query()
      .whereNull('parent_id')
      .where('status', IncidentStatus.RESOLVED)
      .where('resolved_at', '>=', DateTime.now().minus({ hours: 24 }).toJSDate())

    if (userId != null) {
      qbOpen.where('user_id', userId)
      qbAck.where('user_id', userId)
      qbResolved.where('user_id', userId)
    }

    const [openRes, ackRes, resolvedRes] = await Promise.all([
      qbOpen.count('* as total'),
      qbAck.count('* as total'),
      qbResolved.count('* as total'),
    ])

    const open = Number(openRes[0].$extras.total)
    const acknowledged = Number(ackRes[0].$extras.total)

    return {
      open,
      acknowledged,
      resolved_24h: Number(resolvedRes[0].$extras.total),
      total_active: open + acknowledged,
    }
  }
}

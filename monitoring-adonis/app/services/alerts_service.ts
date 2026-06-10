import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import Alert from '#models/alert'
import User from '#models/user'
import Incident from '#models/incident'
import Device from '#models/device'
import { IncidentStatus } from '../enums/incident_status.js'
import { formatPaginatedResponse } from '#helpers/pagination_helper'
import AlertEngineService from '#services/alert_engine_service'
import BroadcastService from '#services/broadcast_service'

@inject()
export default class AlertsService {
  constructor(
    private alertEngineService: AlertEngineService,
    private broadcastService: BroadcastService
  ) {}
  async index(
    user: User,
    query: {
      severity?: string
      metric_type?: string
      is_active?: boolean
      page?: number
      limit?: number
    }
  ) {
    const page = query.page || 1
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = Alert.query().preload('user')
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where((query) => {
        query.where('user_id', user.id).orWhereNull('user_id')
      })
    }

    if (query.severity) {
      qb.where('severity', query.severity)
    }

    if (query.metric_type) {
      qb.where('metric_type', query.metric_type)
    }

    if (query.is_active !== undefined) {
      qb.where('is_active', query.is_active)
    }

    // limit=-1 means fetch all rows without pagination
    if (limit === -1) {
      const allRows = await qb.orderBy('created_at', 'desc')
      return {
        data: allRows.map((r: any) => (r.serialize ? r.serialize() : r)),
        meta: {
          total: allRows.length,
          per_page: allRows.length,
          current_page: 1,
          last_page: 1,
          first_page: 1,
          first_page_url: '',
          last_page_url: '',
          next_page_url: null,
          previous_page_url: null,
        },
      }
    }

    const result = await qb.orderBy('created_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  async show(id: number, user: User) {
    const qb = Alert.query().where('id', id)
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where((query) => {
        query.where('user_id', user.id).orWhereNull('user_id')
      })
    }

    return qb.firstOrFail()
  }

  async create(user: User, data: any) {
    return await Alert.create({
      name: data.name,
      user_id: user.id,
      metric_type: data.metric_type,
      identifier: data.identifier,
      operator: data.operator,
      threshold: data.threshold,
      severity: data.severity,
      is_active: data.is_active,
    })
  }

  async update(id: number, user: User, data: any) {
    const alert = await this.show(id, user)
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if ((alert.metric_type === 'ai_anomaly' || alert.user_id === null) && !isAdmin) {
      throw new Error('System alerts cannot be modified')
    }

    const oldSeverity = alert.severity
    const newSeverity = data.severity ?? alert.severity
    const oldIsActive = alert.is_active
    const newIsActive = data.is_active ?? alert.is_active

    alert.merge({
      name: data.name ?? alert.name,
      metric_type: data.metric_type ?? alert.metric_type,
      identifier: data.identifier !== undefined ? data.identifier : alert.identifier,
      operator: data.operator ?? alert.operator,
      threshold: data.threshold ?? alert.threshold,
      severity: newSeverity,
      is_active: newIsActive,
    })
    await alert.save()

    await this.syncIncidentsAndDeviceStatus(
      alert.id,
      oldSeverity,
      newSeverity,
      oldIsActive,
      newIsActive
    )

    return alert
  }

  async destroy(id: number, user: User) {
    const alert = await this.show(id, user)
    if (alert.metric_type === 'ai_anomaly' || alert.user_id === null) {
      throw new Error('System alerts cannot be deleted')
    }

    // Find all devices with active incidents for this alert before deletion
    const activeIncidents = await Incident.query()
      .where('alert_id', alert.id)
      .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])

    const deviceIds = Array.from(new Set(activeIncidents.map((i) => i.device_id)))

    // Delete the alert (will cascade delete the incidents in DB)
    await alert.delete()

    // Re-evaluate the status of each affected device
    for (const deviceId of deviceIds) {
      const device = await Device.find(deviceId)
      if (device) {
        await this.alertEngineService.updateDeviceStatus(device)
        // Broadcast the device update to the frontend
        await this.broadcastService.emitToUser(device.user_id!, 'device.updated', {
          id: device.id,
          status: device.status,
        })
      }
    }
  }

  async toggle(id: number, user: User, targetIsActive?: boolean) {
    const alert = await this.show(id, user)
    const isAdmin =
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))

    if ((alert.metric_type === 'ai_anomaly' || alert.user_id === null) && !isAdmin) {
      throw new Error('System alerts cannot be toggled')
    }

    const oldSeverity = alert.severity
    const oldIsActive = alert.is_active
    const newIsActive = targetIsActive !== undefined ? targetIsActive : !alert.is_active

    alert.is_active = newIsActive
    await alert.save()

    await this.syncIncidentsAndDeviceStatus(
      alert.id,
      oldSeverity,
      oldSeverity,
      oldIsActive,
      newIsActive
    )

    return alert
  }

  /**
   * Synchronizes database incidents and device statuses after an alert update.
   */
  private async syncIncidentsAndDeviceStatus(
    alertId: number,
    oldSeverity: string,
    newSeverity: string,
    oldIsActive: boolean,
    newIsActive: boolean
  ) {
    if (oldSeverity !== newSeverity || (oldIsActive && !newIsActive)) {
      // Find active incidents for this alert
      const activeIncidents = await Incident.query()
        .where('alert_id', alertId)
        .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])

      if (activeIncidents.length > 0) {
        const deviceIds = Array.from(new Set(activeIncidents.map((i) => i.device_id)))

        if (oldIsActive && !newIsActive) {
          // Deactivated: Resolve all open/acknowledged parent and child incidents
          const now = DateTime.now()
          await Incident.query()
            .where('alert_id', alertId)
            .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
            .update({
              status: IncidentStatus.RESOLVED,
              resolved_at: now.toJSDate(),
              notes: 'Auto-resolved: Alert deactivated',
            })
        } else if (oldSeverity !== newSeverity) {
          // Severity changed: Update severity for all open/acknowledged incidents
          await Incident.query()
            .where('alert_id', alertId)
            .whereIn('status', [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED])
            .update({ severity: newSeverity })
        }

        // Re-evaluate the status of each affected device and broadcast the update
        for (const deviceId of deviceIds) {
          const device = await Device.find(deviceId)
          if (device) {
            await this.alertEngineService.updateDeviceStatus(device)
            // Broadcast the device update to the frontend
            await this.broadcastService.emitToUser(device.user_id!, 'device.updated', {
              id: device.id,
              status: device.status,
            })
          }
        }
      }
    }
  }
}

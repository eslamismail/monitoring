import { inject } from '@adonisjs/core'
import { IncidentStatus } from '../enums/incident_status.js'
import { DateTime } from 'luxon'
import BroadcastService from '#services/broadcast_service'
import Incident from '#models/incident'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class IncidentsService {
  constructor(private broadcastService: BroadcastService) {}

  /**
   * Get incident statistics: open, acknowledged, resolved in last 24h.
   */
  async getStats() {
    const open = await Incident.query().where('status', IncidentStatus.OPEN).count('* as total')
    const acknowledged = await Incident.query()
      .where('status', IncidentStatus.ACKNOWLEDGED)
      .count('* as total')

    const twentyFourHoursAgo = DateTime.now().minus({ hours: 24 })
    const resolved24h = await Incident.query()
      .where('status', IncidentStatus.RESOLVED)
      .where('resolved_at', '>=', twentyFourHoursAgo.toJSDate())
      .count('* as total')

    const openCount = Number(open[0].$extras.total)
    const ackCount = Number(acknowledged[0].$extras.total)
    const resolvedCount = Number(resolved24h[0].$extras.total)

    return {
      open: openCount,
      acknowledged: ackCount,
      resolved_24h: resolvedCount,
      total_active: openCount + ackCount,
    }
  }

  /**
   * List incidents with optional filtering and pagination.
   */
  async index(query: {
    status?: string
    device_id?: number
    severity?: string
    page?: number
    limit?: number
  }) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Incident.query().preload('alert').preload('device')

    if (query.status) qb.where('status', query.status)
    if (query.device_id) qb.where('device_id', query.device_id)
    if (query.severity) qb.where('severity', query.severity)

    const result = await qb.orderBy('triggered_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  /**
   * Find a single incident by ID.
   */
  async show(id: number) {
    return Incident.query()
      .where('id', id)
      .preload('alert')
      .preload('device')
      .preload('acknowledgedByUser')
      .firstOrFail()
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge(id: number, userId: number, notes?: string) {
    const inc = await this.show(id)
    inc.status = IncidentStatus.ACKNOWLEDGED
    inc.acknowledgedAt = DateTime.now()
    inc.acknowledgedBy = userId
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats()
    await this.broadcastService.broadcast('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.deviceId,
      stats: stats,
    })

    return inc
  }

  /**
   * Resolve an incident.
   */
  async resolve(id: number, notes?: string) {
    const inc = await this.show(id)
    inc.status = IncidentStatus.RESOLVED
    inc.resolvedAt = DateTime.now()
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats()
    await this.broadcastService.broadcast('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.deviceId,
      stats: stats,
    })

    return inc
  }
}

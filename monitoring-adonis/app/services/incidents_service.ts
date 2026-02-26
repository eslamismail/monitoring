import { inject } from '@adonisjs/core'
import Incident, { IncidentStatus } from '#models/incident'
import { DateTime } from 'luxon'
import ws from '#services/ws_service'

@inject()
export default class IncidentsService {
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

  async findAll(query: {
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

    return qb.orderBy('triggered_at', 'desc').paginate(page, limit)
  }

  async findOne(id: number) {
    return Incident.query()
      .where('id', id)
      .preload('alert')
      .preload('device')
      .preload('acknowledgedByUser')
      .firstOrFail()
  }

  async acknowledge(id: number, userId: number, notes?: string) {
    const inc = await this.findOne(id)
    inc.status = IncidentStatus.ACKNOWLEDGED
    inc.acknowledgedAt = DateTime.now()
    inc.acknowledgedBy = userId
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats()
    ws.io?.emit('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.deviceId,
      stats: stats,
    })

    return inc
  }

  async resolve(id: number, notes?: string) {
    const inc = await this.findOne(id)
    inc.status = IncidentStatus.RESOLVED
    inc.resolvedAt = DateTime.now()
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats()
    ws.io?.emit('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.deviceId,
      stats: stats,
    })

    return inc
  }
}

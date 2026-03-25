import { inject } from '@adonisjs/core'
import { IncidentStatus } from '../enums/incident_status.js'
import { DateTime } from 'luxon'
import BroadcastService from '#services/broadcast_service'
import Incident from '#models/incident'
import { formatPaginatedResponse } from '#helpers/pagination_helper'
import fs from 'node:fs/promises'
import path from 'node:path'
import IncidentAnalyzerService from '#services/incident_analyzer_service'
import StorageService from '#services/storage_service'

@inject()
export default class IncidentsService {
  constructor(
    private broadcastService: BroadcastService,
    private analyzer: IncidentAnalyzerService,
    private storage: StorageService
  ) {}

  /**
   * Get incident statistics: open, acknowledged, resolved in last 24h.
   */
  async getStats(userId: number) {
    const open = await Incident.query()
      .where('user_id', userId)
      .where('status', IncidentStatus.OPEN)
      .count('* as total')
    const acknowledged = await Incident.query()
      .where('user_id', userId)
      .where('status', IncidentStatus.ACKNOWLEDGED)
      .count('* as total')

    const twentyFourHoursAgo = DateTime.now().minus({ hours: 24 })
    const resolved24h = await Incident.query()
      .where('user_id', userId)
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
  async index(
    userId: number,
    query: {
      status?: string
      device_id?: number
      severity?: string
      metric_type?: string
      exclude_metric_type?: string
      page?: number
      limit?: number
    }
  ) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Incident.query().where('user_id', userId).preload('alert').preload('device')

    if (query.status) qb.where('status', query.status)
    if (query.device_id) qb.where('device_id', query.device_id)
    if (query.severity) qb.where('severity', query.severity)
    if (query.metric_type) {
      if (query.metric_type === 'ai_anomaly') {
        qb.where((q) => {
          q.where('message', 'like', '%AI Anomaly%').orWhere(
            'message',
            'like',
            '%Anomaly detected%'
          )
        })
      } else {
        qb.whereIn('alert_id', (sub) => {
          sub.from('alerts').select('id').where('metric_type', query.metric_type!)
        })
      }
    }
    if (query.exclude_metric_type) {
      if (query.exclude_metric_type === 'ai_anomaly') {
        qb.where((q) => {
          q.whereNot('message', 'like', '%AI Anomaly%').andWhereNot(
            'message',
            'like',
            '%Anomaly detected%'
          )
        })
      } else {
        qb.whereNotIn('alert_id', (sub) => {
          sub.from('alerts').select('id').where('metric_type', query.exclude_metric_type!)
        })
      }
    }

    const result = await qb.orderBy('triggered_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  /**
   * Find a single incident by ID.
   */
  async show(id: number, userId?: number) {
    const qb = Incident.query().where('id', id)
    if (userId) qb.where('user_id', userId)
    return qb.preload('alert').preload('device').preload('acknowledged_by_user').firstOrFail()
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge(id: number, userId: number, notes?: string) {
    const inc = await this.show(id, userId)
    inc.status = IncidentStatus.ACKNOWLEDGED
    inc.acknowledged_at = DateTime.now()
    inc.acknowledged_by = userId
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats(userId)
    await this.broadcastService.broadcast('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.device_id,
      user_id: userId,
      stats: stats,
    })

    return inc
  }

  /**
   * Resolve an incident.
   */
  async resolve(id: number, userId: number, notes?: string) {
    const inc = await this.show(id, userId)
    inc.status = IncidentStatus.RESOLVED
    inc.resolved_at = DateTime.now()
    if (notes) inc.notes = notes
    await inc.save()

    const stats = await this.getStats(userId)
    await this.broadcastService.broadcast('incident.updated', {
      incident_id: inc.id,
      status: inc.status,
      device_id: inc.device_id,
      user_id: userId,
      stats: stats,
    })

    return inc
  }

  /**
   * Get forensic report for an incident.
   */
  async getForensicReport(id: number, userId: number) {
    const incident = await this.show(id, userId)
    const deviceId = incident.device_id
    const triggeredAt = incident.triggered_at.toMillis()

    const dir = this.storage.getIncidentLogsPath()
    try {
      const files = await fs.readdir(dir)
      const deviceFiles = files
        .filter((f) => f.startsWith(`device_${deviceId}_`))
        .map((f) => {
          const parts = f.split('_')
          // filename: device_{id}_{timestamp}.json
          const timestampStr = parts[2].replace('.json', '')
          const timestamp = parseInt(timestampStr)
          return { filename: f, timestamp }
        })
        .filter((f) => !isNaN(f.timestamp))
        .sort((a, b) => Math.abs(a.timestamp - triggeredAt) - Math.abs(b.timestamp - triggeredAt))

      if (deviceFiles.length === 0) {
        return null
      }

      // We want the one closest in time, but ideally after or slightly before
      const bestMatch = deviceFiles[0]
      const content = await fs.readFile(path.join(dir, bestMatch.filename), 'utf-8')
      const rawData = JSON.parse(content)

      // Add human-readable analysis
      const treatment = this.analyzer.analyzeSystemIncident(rawData)

      return {
        ...rawData,
        treatment,
      }
    } catch (error) {
      return null
    }
  }
}

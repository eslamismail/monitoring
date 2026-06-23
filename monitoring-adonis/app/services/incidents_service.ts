import { inject } from '@adonisjs/core'
import { IncidentStatus } from '../enums/incident_status.js'
import { DateTime } from 'luxon'
import BroadcastService from '#services/broadcast_service'
import Incident from '#models/incident'
import User from '#models/user'
import { formatPaginatedResponse } from '#helpers/pagination_helper'
import fs from 'node:fs/promises'
import path from 'node:path'
import IncidentAnalyzerService from '#services/incident_analyzer_service'
import StorageService from '#services/storage_service'
import db from '@adonisjs/lucid/services/db'
import AlertEngineService from '#services/alert_engine_service'

import { escapeLikePattern } from '#helpers/string_helper'

@inject()
export default class IncidentsService {
  constructor(
    private broadcastService: BroadcastService,
    private analyzer: IncidentAnalyzerService,
    private storage: StorageService,
    private alertEngine: AlertEngineService
  ) {}

  /**
   * Get incident statistics: open, acknowledged, resolved in last 24h.
   * Uses a single aggregation query instead of three separate count queries.
   */
  async getStats(user: User) {
    const twentyFourHoursAgo = DateTime.now().minus({ hours: 24 }).toJSDate()

    const qb = db.from('incidents').whereNull('parent_id')
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }

    const stats = await qb
      .select(
        db.raw(`SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as open_count`, [IncidentStatus.OPEN]),
        db.raw(`SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as ack_count`, [
          IncidentStatus.ACKNOWLEDGED,
        ]),
        db.raw(
          `SUM(CASE WHEN status = ? AND resolved_at >= ? THEN 1 ELSE 0 END) as resolved_24h_count`,
          [IncidentStatus.RESOLVED, twentyFourHoursAgo]
        )
      )
      .first()

    const openCount = Number(stats?.open_count || 0)
    const ackCount = Number(stats?.ack_count || 0)
    const resolvedCount = Number(stats?.resolved_24h_count || 0)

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
    user: User,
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
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = Incident.query().whereNull('parent_id')
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
      qb.where('user_id', user.id)
    }
    qb.preload('alert').preload('device')

    if (query.status) qb.where('status', query.status)
    if (query.device_id) qb.where('device_id', query.device_id)
    if (query.severity) qb.where('severity', query.severity)
    if (query.metric_type) {
      if (query.metric_type === 'ai_anomaly') {
        qb.where((q) => {
          const search = escapeLikePattern('AI Anomaly')
          const search2 = escapeLikePattern('Anomaly detected')
          q.where('message', 'like', `%${search}%`).orWhere('message', 'like', `%${search2}%`)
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
          const search = escapeLikePattern('AI Anomaly')
          const search2 = escapeLikePattern('Anomaly detected')
          q.whereNot('message', 'like', `%${search}%`).andWhereNot(
            'message',
            'like',
            `%${search2}%`
          )
        })
      } else {
        qb.whereNotIn('alert_id', (sub) => {
          sub.from('alerts').select('id').where('metric_type', query.exclude_metric_type!)
        })
      }
    }

    // limit=-1 means fetch all rows without pagination
    if (limit === -1) {
      const allRows = await qb.orderBy('triggered_at', 'desc')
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

    const result = await qb.orderBy('triggered_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  /**
   * Find a single incident by ID.
   */
  async show(id: number, user?: User) {
    const qb = Incident.query().where('id', id)
    if (user) {
      if (
        !(await user.hasRole('admin')) &&
        !(await user.hasRole('super_admin')) &&
        !(await user.hasRole('superadmin'))
      )
        qb.where('user_id', user.id)
    }
    return qb
      .preload('alert')
      .preload('device')
      .preload('acknowledged_by_user')
      .preload('children', (childrenQuery) => {
        childrenQuery.orderBy('triggered_at', 'desc')
      })
      .firstOrFail()
  }

  /**
   * Acknowledge an incident.
   */
  async acknowledge(id: number, user: User, notes?: string) {
    const inc = await this.show(id, user)
    inc.status = IncidentStatus.ACKNOWLEDGED
    inc.acknowledged_at = DateTime.now()
    inc.acknowledged_by = user.id
    if (notes) inc.notes = notes
    await inc.save()

    await Incident.query().where('parent_id', inc.id).update({
      status: IncidentStatus.ACKNOWLEDGED,
      acknowledged_at: new Date(),
      acknowledged_by: user.id,
    })

    const stats = await this.getStats(user)
    if (inc.user_id != null) {
      await this.broadcastService.emitToUser(inc.user_id, 'incident.updated', {
        incident_id: inc.id,
        status: inc.status,
        device_id: inc.device_id,
        user_id: inc.user_id,
        stats: stats,
      })
    }

    if (inc.device) {
      await this.alertEngine.updateDeviceStatus(inc.device)
    }

    return inc
  }

  /**
   * Resolve an incident.
   */
  async resolve(id: number, user: User, notes?: string) {
    const inc = await this.show(id, user)
    inc.status = IncidentStatus.RESOLVED
    inc.resolved_at = DateTime.now()
    if (notes) inc.notes = notes
    await inc.save()

    await Incident.query().where('parent_id', inc.id).update({
      status: IncidentStatus.RESOLVED,
      resolved_at: new Date(),
    })

    const stats = await this.getStats(user)
    if (inc.user_id != null) {
      await this.broadcastService.emitToUser(inc.user_id, 'incident.updated', {
        incident_id: inc.id,
        status: inc.status,
        device_id: inc.device_id,
        user_id: inc.user_id,
        stats: stats,
      })
    }

    if (inc.device) {
      await this.alertEngine.updateDeviceStatus(inc.device)
    }

    return inc
  }

  /**
   * Get forensic report for an incident.
   */
  async getForensicReport(id: number, user: User) {
    const incident = await this.show(id, user)
    const deviceId = incident.device_id
    const triggeredAt = incident.triggered_at.toMillis() - (new Date().getTimezoneOffset() * 60 * 1000)

    const dir = this.storage.getIncidentLogsPath()
    try {
      const files = await fs.readdir(dir)
      const deviceFiles = []

      for (const f of files) {
        if (f.startsWith(`device_${deviceId}_`)) {
          const parts = f.split('_')
          // filename: device_{id}_{timestamp}.json
          const timestampStr = parts[2].replace('.json', '')
          const timestamp = Number.parseInt(timestampStr)
          if (!isNaN(timestamp)) {
            // Check file size to filter out empty/truncated captures
            const filePath = path.join(dir, f)
            const stat = await fs.stat(filePath)
            if (stat.size > 1000) { // Only keep files larger than 1KB
              deviceFiles.push({ filename: f, timestamp })
            }
          }
        }
      }

      deviceFiles.sort((a, b) => Math.abs(a.timestamp - triggeredAt) - Math.abs(b.timestamp - triggeredAt))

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

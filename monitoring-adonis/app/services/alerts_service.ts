import { inject } from '@adonisjs/core'
import Alert from '#models/alert'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class AlertsService {
  async index(
    userId: number,
    query: {
      severity?: string
      metric_type?: string
      is_active?: boolean
      page?: number
      limit?: number
    }
  ) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Alert.query().where('user_id', userId)

    if (query.severity) {
      qb.where('severity', query.severity)
    }

    if (query.metric_type) {
      qb.where('metric_type', query.metric_type)
    }

    if (query.is_active !== undefined) {
      qb.where('is_active', query.is_active)
    }

    const result = await qb.orderBy('created_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  async show(id: number, userId: number) {
    return Alert.query().where('id', id).where('user_id', userId).firstOrFail()
  }

  async create(userId: number, data: any) {
    try {
      return await Alert.create({
        name: data.name,
        user_id: userId,
        metric_type: data.metric_type || data.metricType,
        identifier: data.identifier,
        operator: data.operator,
        threshold: data.threshold,
        severity: data.severity,
        is_active: data.is_active !== undefined ? data.is_active : data.isActive,
      })
    } catch (err) {
      console.error('ALERT CREATE ERROR:', err)
      throw err
    }
  }

  async update(id: number, userId: number, data: any) {
    const alert = await this.show(id, userId)
    alert.merge({
      name: data.name ?? alert.name,
      metric_type: data.metric_type ?? data.metricType ?? alert.metric_type,
      identifier: data.identifier !== undefined ? data.identifier : alert.identifier,
      operator: data.operator ?? alert.operator,
      threshold: data.threshold ?? alert.threshold,
      severity: data.severity ?? alert.severity,
      is_active: data.is_active !== undefined ? data.is_active : (data.isActive ?? alert.is_active),
    })
    await alert.save()
    return alert
  }

  async destroy(id: number, userId: number) {
    const alert = await this.show(id, userId)
    await alert.delete()
  }

  async toggle(id: number, userId: number, targetIsActive?: boolean) {
    const alert = await this.show(id, userId)
    if (targetIsActive !== undefined) {
      alert.is_active = targetIsActive
    } else {
      alert.is_active = !alert.is_active
    }
    await alert.save()
    return alert
  }
}

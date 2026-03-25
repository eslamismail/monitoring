import { inject } from '@adonisjs/core'
import Alert from '#models/alert'
import User from '#models/user'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class AlertsService {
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
    const limit = query.limit || 15

    const qb = Alert.query()
    if (!(await user.hasRole('admin'))) {
      qb.where('user_id', user.id)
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

    const result = await qb.orderBy('created_at', 'desc').paginate(page, limit)
    return formatPaginatedResponse(result)
  }

  async show(id: number, user: User) {
    const qb = Alert.query().where('id', id)
    if (!(await user.hasRole('admin'))) {
      qb.where('user_id', user.id)
    }
    return qb.firstOrFail()
  }

  async create(user: User, data: any) {
    try {
      return await Alert.create({
        name: data.name,
        user_id: user.id,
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

  async update(id: number, user: User, data: any) {
    const alert = await this.show(id, user)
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

  async destroy(id: number, user: User) {
    const alert = await this.show(id, user)
    await alert.delete()
  }

  async toggle(id: number, user: User, targetIsActive?: boolean) {
    const alert = await this.show(id, user)
    if (targetIsActive !== undefined) {
      alert.is_active = targetIsActive
    } else {
      alert.is_active = !alert.is_active
    }
    await alert.save()
    return alert
  }
}

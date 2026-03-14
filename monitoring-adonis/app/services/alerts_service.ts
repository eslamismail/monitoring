import { inject } from '@adonisjs/core'
import Alert from '#models/alert'
import { formatPaginatedResponse } from '#helpers/pagination_helper'

@inject()
export default class AlertsService {
  async index(query: {
    device_id?: number
    severity?: string
    metric_type?: string
    is_active?: boolean
    page?: number
    limit?: number
  }) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Alert.query().preload('device')

    if (query.device_id) {
      qb.where('device_id', query.device_id)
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

  async show(id: number) {
    return Alert.query().where('id', id).preload('device').firstOrFail()
  }

  async create(data: any) {
    try {
      return await Alert.create({
        name: data.name,
        device_id: data.device_id !== undefined ? data.device_id : data.deviceId,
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

  async update(id: number, data: any) {
    const alert = await this.show(id)
    alert.merge({
      name: data.name ?? alert.name,
      device_id: data.device_id !== undefined ? data.device_id : (data.deviceId ?? alert.device_id),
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

  async destroy(id: number) {
    const alert = await this.show(id)
    await alert.delete()
  }

  async toggle(id: number, targetIsActive?: boolean) {
    const alert = await this.show(id)
    if (targetIsActive !== undefined) {
      alert.is_active = targetIsActive
    } else {
      alert.is_active = !alert.is_active
    }
    await alert.save()
    return alert
  }
}

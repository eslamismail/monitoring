import { inject } from '@adonisjs/core'

@inject()
export default class AlertsService {
  async findAll(query: { device_id?: number; is_active?: boolean; page?: number; limit?: number }) {
    const page = query.page || 1
    const limit = query.limit || 15

    const { default: AlertModel } = await import('#models/alert')
    const qb = AlertModel.query().preload('device')

    if (query.device_id) {
      qb.where('device_id', query.device_id)
    }

    if (query.is_active !== undefined) {
      qb.where('is_active', query.is_active)
    }

    const result = await qb.orderBy('created_at', 'desc').paginate(page, limit)
    const { formatPaginatedResponse } = await import('#helpers/pagination_helper')
    return formatPaginatedResponse(result)
  }

  async findOne(id: number) {
    const { default: AlertModel } = await import('#models/alert')
    return AlertModel.query().where('id', id).preload('device').firstOrFail()
  }

  async create(data: any) {
    try {
      const { default: AlertModel } = await import('#models/alert')
      return await AlertModel.create({
        name: data.name,
        deviceId: data.device_id !== undefined ? data.device_id : data.deviceId,
        metricType: data.metric_type || data.metricType,
        identifier: data.identifier,
        operator: data.operator,
        threshold: data.threshold,
        severity: data.severity,
        isActive: data.is_active !== undefined ? data.is_active : data.isActive,
      })
    } catch (err) {
      console.error('AlERT CREATE ERROR:', err)
      throw err
    }
  }

  async update(id: number, data: any) {
    const alert = await this.findOne(id)
    alert.merge({
      name: data.name ?? alert.name,
      deviceId: data.device_id !== undefined ? data.device_id : (data.deviceId ?? alert.deviceId),
      metricType: data.metric_type ?? data.metricType ?? alert.metricType,
      identifier: data.identifier !== undefined ? data.identifier : alert.identifier,
      operator: data.operator ?? alert.operator,
      threshold: data.threshold ?? alert.threshold,
      severity: data.severity ?? alert.severity,
      isActive: data.is_active !== undefined ? data.is_active : (data.isActive ?? alert.isActive),
    })
    await alert.save()
    return alert
  }

  async remove(id: number) {
    const alert = await this.findOne(id)
    await alert.delete()
  }

  async toggle(id: number) {
    const alert = await this.findOne(id)
    alert.isActive = !alert.isActive
    await alert.save()
    return alert
  }
}

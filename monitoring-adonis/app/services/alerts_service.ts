import { inject } from '@adonisjs/core'
import Alert from '#models/alert'

@inject()
export default class AlertsService {
  async findAll(query: { device_id?: number; is_active?: boolean; page?: number; limit?: number }) {
    const page = query.page || 1
    const limit = query.limit || 15

    const qb = Alert.query().preload('device')

    if (query.device_id) {
      qb.where('device_id', query.device_id)
    }

    if (query.is_active !== undefined) {
      qb.where('is_active', query.is_active)
    }

    return qb.orderBy('created_at', 'desc').paginate(page, limit)
  }

  async findOne(id: number) {
    return Alert.query().where('id', id).preload('device').firstOrFail()
  }

  async create(data: any) {
    return Alert.create(data)
  }

  async update(id: number, data: any) {
    const alert = await this.findOne(id)
    alert.merge(data)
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

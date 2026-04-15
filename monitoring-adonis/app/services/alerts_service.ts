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
    const limit = query.limit !== undefined ? Number(query.limit) : 15

    const qb = Alert.query()
    if (
      !(await user.hasRole('admin')) &&
      !(await user.hasRole('super_admin')) &&
      !(await user.hasRole('superadmin'))
    ) {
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
      qb.where('user_id', user.id)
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
    alert.merge({
      name: data.name ?? alert.name,
      metric_type: data.metric_type ?? alert.metric_type,
      identifier: data.identifier !== undefined ? data.identifier : alert.identifier,
      operator: data.operator ?? alert.operator,
      threshold: data.threshold ?? alert.threshold,
      severity: data.severity ?? alert.severity,
      is_active: data.is_active ?? alert.is_active,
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

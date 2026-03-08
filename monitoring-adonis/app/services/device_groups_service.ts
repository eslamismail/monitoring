import { inject } from '@adonisjs/core'
import DeviceGroup from '#models/device_group'

@inject()
export default class DeviceGroupsService {
  async index() {
    return DeviceGroup.query().orderBy('name', 'asc')
  }

  async show(id: number) {
    return DeviceGroup.query().where('id', id).preload('devices').firstOrFail()
  }

  async create(data: any) {
    return DeviceGroup.create(data)
  }

  async update(id: number, data: any) {
    const group = await this.show(id)
    group.merge(data)
    await group.save()
    return group
  }

  async destroy(id: number) {
    const group = await this.show(id)
    await group.delete()
  }
}

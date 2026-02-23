import { inject } from '@adonisjs/core'
import DeviceGroup from '#models/device_group'

@inject()
export default class DeviceGroupsService {
  async findAll() {
    return DeviceGroup.query().orderBy('name', 'asc')
  }

  async findOne(id: number) {
    return DeviceGroup.query().where('id', id).preload('devices').firstOrFail()
  }

  async create(data: any) {
    return DeviceGroup.create(data)
  }

  async update(id: number, data: any) {
    const group = await this.findOne(id)
    group.merge(data)
    await group.save()
    return group
  }

  async remove(id: number) {
    const group = await this.findOne(id)
    await group.delete()
  }
}

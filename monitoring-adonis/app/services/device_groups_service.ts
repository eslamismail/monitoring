import { inject } from '@adonisjs/core'

@inject()
export default class DeviceGroupsService {
  async findAll() {
    const { default: DeviceGroupModel } = await import('#models/device_group')
    return DeviceGroupModel.query().orderBy('name', 'asc')
  }

  async findOne(id: number) {
    const { default: DeviceGroupModel } = await import('#models/device_group')
    return DeviceGroupModel.query().where('id', id).preload('devices').firstOrFail()
  }

  async create(data: any) {
    const { default: DeviceGroupModel } = await import('#models/device_group')
    return DeviceGroupModel.create(data)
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

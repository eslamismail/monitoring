import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import SettingsService from '#services/settings_service'

@inject()
export default class SettingsController {
  constructor(private settingsService: SettingsService) {}

  async index() {
    return this.settingsService.getAll()
  }

  async update({ request }: HttpContext) {
    const { settings } = request.only(['settings'])
    return this.settingsService.update(settings)
  }
}

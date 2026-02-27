import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import SettingsService from '#services/settings_service'
import MailService from '#services/mail_service'
import { updateSettingsValidator } from '#validators/settings'

@inject()
export default class SettingsController {
  constructor(
    private settingsService: SettingsService,
    private mailService: MailService
  ) {}

  /**
   * Get all settings as a flat key-value map.
   */
  async index() {
    return this.settingsService.getAll()
  }

  /**
   * Update multiple settings at once.
   */
  async update({ request }: HttpContext) {
    const { settings } = await request.validateUsing(updateSettingsValidator)
    return this.settingsService.update(settings)
  }

  /**
   * Send a test email to verify SMTP configuration.
   */
  async testSmtp({ response }: HttpContext) {
    try {
      await this.mailService.sendTestEmail()
      return response.ok({ message: 'Test email sent successfully!' })
    } catch (err: any) {
      return response.internalServerError({
        message: `Failed to send test email: ${err.message}`,
      })
    }
  }
}

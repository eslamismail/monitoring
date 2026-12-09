import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import SettingsService from '#services/settings_service'
import MailService from '#services/mail_service'
import { updateSettingsValidator } from '#validators/settings'

import BaseController from '#controllers/base_controller'

@inject()
export default class SettingsController extends BaseController {
  constructor(
    private settingsService: SettingsService,
    private mailService: MailService
  ) {
    super()
  }

  /**
   * Get all settings as a flat key-value map.
   */
  async index(ctx: HttpContext) {
    const userId = ctx.auth.user?.id
    const data = await this.settingsService.getAll(userId)
    return this.success(ctx, data)
  }

  /**
   * Get public settings.
   */
  async public(ctx: HttpContext) {
    const data = await this.settingsService.getAll()
    return this.success(ctx, {
      app_name: data.app_name,
      theme: data.theme,
      primary_color: data.primary_color,
      secondary_color: data.secondary_color,
    })
  }

  /**
   * Update multiple settings at once.
   */
  async update(ctx: HttpContext) {
    const { settings } = await ctx.request.validateUsing(updateSettingsValidator)
    const userId = ctx.auth.user?.id
    const data = await this.settingsService.update(settings, userId)

    // An admin's email switch is the system-wide switch: mirror it globally so
    // turning it off stops notification emails for every device/user.
    const user = ctx.auth.user as any
    if (user && (settings as any).email_notifications !== undefined) {
      const isAdmin =
        (await user.hasRole('admin')) ||
        (await user.hasRole('super_admin')) ||
        (await user.hasRole('superadmin'))
      if (isAdmin) {
        await this.settingsService.update(
          { email_notifications: (settings as any).email_notifications },
          undefined
        )
      }
    }

    return this.success(ctx, data, 'Settings updated successfully')
  }

  /**
   * Send a test email to verify SMTP configuration.
   */
  async testSmtp(ctx: HttpContext) {
    try {
      await this.mailService.sendTestEmail(ctx.auth.user)
      return this.success(ctx, null, 'Test email sent successfully!')
    } catch (err: any) {
      return this.error(ctx, `Failed to send test email: ${err.message}`, 500)
    }
  }
}

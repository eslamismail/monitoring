import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import SettingsService from '#services/settings_service'
import nodemailer from 'nodemailer'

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

  async testSmtp({ response }: HttpContext) {
    try {
      const smtpHost = await this.settingsService.get<string>('smtp_host', '')
      const smtpPort = await this.settingsService.get<number>('smtp_port', 587)
      const smtpUsername = await this.settingsService.get<string>('smtp_username', '')
      const smtpPassword = await this.settingsService.get<string>('smtp_password', '')
      const smtpSecure = await this.settingsService.get<boolean>('smtp_secure', false)
      const smtpFromAddress = await this.settingsService.get<string>(
        'smtp_from_address',
        'monitoring@localhost'
      )
      const notificationEmail = await this.settingsService.get<string>('notification_email', '')

      if (!smtpHost) {
        return response.badRequest({ message: 'SMTP host is required.' })
      }
      if (!notificationEmail) {
        return response.badRequest({
          message: 'Notification email is required. Set it in the Notifications tab.',
        })
      }

      const transport = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: smtpUsername && smtpPassword ? { user: smtpUsername, pass: smtpPassword } : undefined,
      })

      await transport.sendMail({
        from: smtpFromAddress,
        to: notificationEmail,
        subject: 'SNMP Monitor – SMTP Test',
        html: `
          <div style="font-family: sans-serif; padding: 20px;">
            <h2 style="color: #2196F3;">SMTP Configuration Test</h2>
            <p>This is a test email from your <strong>SNMP Monitoring Platform</strong>.</p>
            <p>If you're reading this, your SMTP settings are configured correctly!</p>
            <hr />
            <p><small>Sent at ${new Date().toISOString()}</small></p>
          </div>
        `,
      })

      return response.ok({ message: 'Test email sent successfully!' })
    } catch (err: any) {
      return response.internalServerError({
        message: `Failed to send test email: ${err.message}`,
      })
    }
  }
}

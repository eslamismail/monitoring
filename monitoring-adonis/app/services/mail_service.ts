import { inject } from '@adonisjs/core'
import nodemailer from 'nodemailer'
import logger from '@adonisjs/core/services/logger'
import SettingsService from '#services/settings_service'
import Incident from '#models/incident'
import Device from '#models/device'
import { AlertSeverity } from '../enums/alert_enums.js'

/**
 * Centralized mail service.
 *
 * All outbound email logic lives here — SMTP transport creation,
 * test emails, and alert notification emails.
 */
@inject()
export default class MailService {
  constructor(private settingsService: SettingsService) {}

  /**
   * Build a nodemailer transport from the DB-stored SMTP settings.
   */
  private async createTransport() {
    const smtpHost = await this.settingsService.get<string>('smtp_host', '')
    const smtpPort = await this.settingsService.get<number>('smtp_port', 587)
    const smtpUsername = await this.settingsService.get<string>('smtp_username', '')
    const smtpPassword = await this.settingsService.get<string>('smtp_password', '')
    const smtpSecure = await this.settingsService.get<boolean>('smtp_secure', false)

    if (!smtpHost) {
      throw new Error('SMTP host is not configured.')
    }

    return nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: smtpUsername && smtpPassword ? { user: smtpUsername, pass: smtpPassword } : undefined,
    })
  }

  /**
   * Send a test email to verify SMTP configuration.
   */
  async sendTestEmail(): Promise<void> {
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost'
    )
    const notificationEmail = await this.settingsService.get<string>('notification_email', '')

    if (!notificationEmail) {
      throw new Error('Notification email is required. Set it in the Notifications tab.')
    }

    const transport = await this.createTransport()

    await transport.sendMail({
      from: fromAddress,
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

    logger.info(`Test email sent to ${notificationEmail}`)
  }

  /**
   * Send an alert notification email for a triggered incident.
   */
  async sendAlertNotification(incident: Incident, device: Device): Promise<void> {
    const emailEnabled = await this.settingsService.get<boolean>('email_notifications', false)
    if (!emailEnabled) {
      logger.debug('Email notifications disabled in settings, skipping.')
      return
    }

    if (
      incident.severity !== AlertSeverity.CRITICAL &&
      incident.severity !== AlertSeverity.WARNING
    ) {
      return
    }

    const smtpHost = await this.settingsService.get<string>('smtp_host', '')
    if (!smtpHost) {
      logger.warn('SMTP host not configured in settings, skipping email notification.')
      return
    }

    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost'
    )
    const adminEmail = await this.settingsService.get<string>(
      'notification_email',
      process.env.ADMIN_EMAIL || 'admin@localhost'
    )

    const transport = await this.createTransport()

    await transport.sendMail({
      from: fromAddress,
      to: adminEmail,
      subject: `[${incident.severity.toUpperCase()}] Device Alert: ${device.name}`,
      html: `
        <div style="font-family: sans-serif; padding: 20px;">
          <h2 style="color: ${incident.severity === AlertSeverity.CRITICAL ? '#dc2626' : '#d97706'}">
            New Alert Triggered
          </h2>
          <p><strong>Device:</strong> ${device.name} (${device.ip_address})</p>
          <p><strong>Severity:</strong> ${incident.severity.toUpperCase()}</p>
          <p><strong>Message:</strong> ${incident.message}</p>
          <p><strong>Time:</strong> ${incident.triggered_at.toISO()}</p>
          <hr />
          <p><small>This is an automated message from your SNMP Monitoring Platform.</small></p>
        </div>
      `,
    })

    logger.info(`Alert email sent to ${adminEmail} for incident ${incident.id}`)
  }
}

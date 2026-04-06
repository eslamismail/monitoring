import { inject } from '@adonisjs/core'
import nodemailer from 'nodemailer'
import logger from '@adonisjs/core/services/logger'
import SettingsService from '#services/settings_service'
import Incident from '#models/incident'
import Device from '#models/device'
import { AlertSeverity } from '../enums/alert_enums.js'
import { Edge } from 'edge.js'
import app from '@adonisjs/core/services/app'

/**
 * Centralized mail service.
 *
 * All outbound email logic lives here — SMTP transport creation,
 * test emails, and alert notification emails.
 */
@inject()
export default class MailService {
  private edge: Edge

  constructor(private settingsService: SettingsService) {
    this.edge = new Edge({ cache: process.env.NODE_ENV === 'production' })
    this.edge.mount(app.makePath('resources/views'))
  }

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

    const html = await this.edge.render('emails/test', {
      time: new Date().toISOString(),
    })

    await transport.sendMail({
      from: fromAddress,
      to: notificationEmail,
      subject: 'monitorapp.app – SMTP Test',
      html,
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

    const isCritical = incident.severity === AlertSeverity.CRITICAL

    const html = await this.edge.render('emails/alert', {
      severityColor: isCritical ? '#dc2626' : '#d97706',
      deviceName: device.name,
      deviceIp: device.ip_address,
      severity: incident.severity.toUpperCase(),
      message: incident.message,
      time: incident.triggered_at.toISO(),
    })

    await transport.sendMail({
      from: fromAddress,
      to: adminEmail,
      subject: `[${incident.severity.toUpperCase()}] Device Alert: ${device.name}`,
      html,
    })

    logger.info(`Alert email sent to ${adminEmail} for incident ${incident.id}`)
  }
}

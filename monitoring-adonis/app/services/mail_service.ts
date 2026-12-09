import { inject } from '@adonisjs/core'
import nodemailer from 'nodemailer'
import logger from '@adonisjs/core/services/logger'
import SettingsService from '#services/settings_service'
import Incident from '#models/incident'
import Device from '#models/device'
import { AlertSeverity } from '../enums/alert_enums.js'
import { Edge } from 'edge.js'
import app from '@adonisjs/core/services/app'
import User from '#models/user'
import env from '#start/env'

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
   * Whether the "Email Notifications" setting is on for this user (falls back
   * to the global setting, then env). Values may be stored as booleans,
   * numbers or strings ("false", "0", "off"), so coerce them strictly.
   */
  async isEmailEnabled(userId?: number): Promise<boolean> {
    const envDefault = env.get('EMAIL_NOTIFICATIONS', !!env.get('SMTP_HOST'))

    // System-wide switch (set when an admin toggles the setting): off = no
    // notification emails for anyone, whatever individual users chose.
    const globalRaw = await this.settingsService.get<unknown>(
      'email_notifications',
      envDefault,
      undefined
    )
    if (!MailService.toBool(globalRaw)) return false
    if (!userId) return true

    // Per-user choice (falls back to the global value when not set)
    const userRaw = await this.settingsService.get<unknown>(
      'email_notifications',
      envDefault,
      userId
    )
    return MailService.toBool(userRaw)
  }

  private static toBool(raw: unknown): boolean {
    if (typeof raw === 'boolean') return raw
    if (typeof raw === 'number') return raw !== 0
    if (typeof raw === 'string') {
      return ['true', '1', 'yes', 'on'].includes(raw.trim().toLowerCase().replace(/"/g, ''))
    }
    return false
  }

  /**
   * Build a nodemailer transport from the DB-stored SMTP settings.
   */
  private async createTransport(userId?: number) {
    const smtpHost = await this.settingsService.get<string>('smtp_host', env.get('SMTP_HOST', ''), userId)
    const smtpPort = await this.settingsService.get<number>(
      'smtp_port',
      Number(env.get('SMTP_PORT', '587')),
      userId
    )
    const smtpUsername = await this.settingsService.get<string>(
      'smtp_username',
      env.get('SMTP_USERNAME', ''),
      userId
    )
    const smtpPassword = await this.settingsService.get<string>(
      'smtp_password',
      env.get('SMTP_PASSWORD', ''),
      userId
    )
    const smtpSecure = await this.settingsService.get<boolean>(
      'smtp_secure',
      env.get('SMTP_SECURE', false),
      userId
    )

    if (!smtpHost) {
      throw new Error('SMTP host is not configured.')
    }

    // Auto-detect secure mode based on standard ports if it seems misconfigured
    // Port 465: Implicit SSL (secure: true)
    // Port 587/25: STARTTLS (secure: false)
    let finalSecure = smtpSecure
    // if (smtpPort === 465) finalSecure = true
    // if (smtpPort === 587 || smtpPort === 25) finalSecure = false

    logger.info(
      `Attempting to create SMTP transport: ${smtpHost}:${smtpPort} (Secure: ${finalSecure})`
    )

    return nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: finalSecure,
      auth: smtpUsername && smtpPassword ? { user: smtpUsername, pass: smtpPassword } : undefined,
      connectionTimeout: 20000,
      greetingTimeout: 20000,
      socketTimeout: 20000,
      // Force IPv4 if IPv6 is unreachable in the current environment
      family: 4,
      tls: {
        // Do not fail on invalid certs (common for internal/dev relays)
        rejectUnauthorized: false,
      },
    } as any)
  }

  /**
   * Send a test email to verify SMTP configuration.
   */
  async sendTestEmail(user?: User): Promise<void> {
    const userId = user?.id
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost',
      userId
    )

    const notificationEmail = await this.settingsService.get<string>(
      'notification_email',
      user?.email || '',
      userId
    )

    logger.info(`Notification email: ${notificationEmail}`)

    if (!notificationEmail) {
      throw new Error('Notification email is required. Set it in the Notifications tab.')
    }

    const transport = await this.createTransport(userId)
    try {
      const html = await this.edge.render('emails/test', {
        time: new Date().toISOString(),
      })

      await transport.sendMail({
        from: fromAddress,
        to: notificationEmail,
        subject: 'MonitorApp – SMTP Test',
        html,
      })

      logger.info(`Test email sent to ${notificationEmail}`)
    } finally {
      transport.close()
    }
  }

  /**
   * Send an alert notification email for a triggered incident.
   */
  async sendAlertNotification(incident: Incident, device: Device): Promise<void> {
    const userId = device.user_id || undefined
    const emailEnabled = await this.isEmailEnabled(userId)

    const admin = await User.query()
      .whereHas('userRoles', (q) => q.whereIn('slug', ['admin', 'super_admin', 'superadmin']))
      .first()

    logger.info(
      `Checking email notification for incident ${incident.id} (device ${device.id}, owner user ${userId ?? 'none/global'}): enabled=${emailEnabled}`
    )

    if (!emailEnabled) {
      logger.debug(
        `Email notifications disabled in settings for incident ${incident.id}, skipping.`
      )
      return
    }

    // Preload user to ensure we can send to the owner if needed
    if (!device.user && device.user_id) {
      await device.load('user')
    }

    if (
      incident.severity !== AlertSeverity.CRITICAL &&
      incident.severity !== AlertSeverity.WARNING
    ) {
      return
    }

    const smtpHost = await this.settingsService.get<string>('smtp_host', env.get('SMTP_HOST', ''), userId)
    if (!smtpHost) {
      logger.warn(
        `SMTP host not configured in settings or .env, skipping email notification for incident ${incident.id}.`
      )
      return
    }

    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      env.get('SMTP_FROM_ADDRESS', 'monitoring@localhost'),
      userId
    )

    // Collect all recipients
    const recipients = new Set<string>()

    // 1. Global notification email (mentioned admin)
    const globalNotifyEmail = await this.settingsService.get<string>('notification_email', '', userId)
    if (globalNotifyEmail) {
      recipients.add(globalNotifyEmail)
    }

    // 1b. Admin email from settings
    const adminEmailSetting = await this.settingsService.get<string>('admin_email', '', userId)
    if (adminEmailSetting) {
      recipients.add(adminEmailSetting)
    }

    // 2. Device owner email
    if (device.user?.email) {
      recipients.add(device.user.email)
    }

    // Fallback if no specific recipients found
    if (recipients.size === 0) {
      if (admin?.email) {
        recipients.add(admin.email)
      } else {
        recipients.add(env.get('ADMIN_EMAIL', 'admin@localhost'))
      }
    }

    const toAddresses = Array.from(recipients).join(', ')
    logger.info(`Sending alert email for incident ${incident.id} to: ${toAddresses}`)
    const transport = await this.createTransport(userId)

    try {
      const isCritical = incident.severity === AlertSeverity.CRITICAL

      let timeStr: string = ''
      if (incident.triggered_at) {
        if (typeof incident.triggered_at.toISO === 'function') {
          timeStr = incident.triggered_at.toISO() || ''
        } else if (incident.triggered_at instanceof Date) {
          timeStr = incident.triggered_at.toISOString()
        } else {
          timeStr = String(incident.triggered_at)
        }
      }

      const html = await this.edge.render('emails/alert', {
        severityColor: isCritical ? '#dc2626' : '#d97706',
        deviceName: device.name,
        deviceIp: device.ip_address,
        severity: incident.severity.toUpperCase(),
        message: incident.message,
        time: timeStr,
      })

      await transport.sendMail({
        from: fromAddress,
        to: toAddresses,
        subject: `[${incident.severity.toUpperCase()}] Device Alert: ${device.name}`,
        html,
      })

      logger.info(`Alert email sent to ${toAddresses} for incident ${incident.id}`)
    } finally {
      transport.close()
    }
  }

  /**
   * Send notification email when a ticket is opened.
   */
  async sendTicketEmail(ticket: any, user: User, isNew: boolean): Promise<void> {
    const userId = user.id
    if (!(await this.isEmailEnabled(userId))) {
      logger.debug(`Email notifications disabled for user ${userId}; skipping ticket email.`)
      return
    }
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost',
      userId
    )

    const adminEmailSetting = await this.settingsService.get<string>('admin_email', '', userId)
    const globalNotifyEmail = await this.settingsService.get<string>('notification_email', '', userId)

    const recipients = new Set<string>()
    if (adminEmailSetting) recipients.add(adminEmailSetting)
    if (globalNotifyEmail) recipients.add(globalNotifyEmail)
    recipients.add(user.email)

    if (recipients.size === 0) {
      const admin = await User.query()
        .whereHas('userRoles', (q) => q.whereIn('slug', ['admin', 'super_admin', 'superadmin']))
        .first()
      if (admin?.email) {
        recipients.add(admin.email)
      } else {
        recipients.add(env.get('ADMIN_EMAIL', 'admin@localhost'))
      }
    }

    const toAddresses = Array.from(recipients).join(', ')
    const smtpHost = await this.settingsService.get<string>('smtp_host', env.get('SMTP_HOST', ''), userId)
    if (!smtpHost) {
      logger.warn(`SMTP host not configured, skipping ticket email for Ticket ${ticket.id}`)
      return
    }

    const transport = await this.createTransport(userId)
    try {
      const firstMessage = ticket.messages && ticket.messages.length > 0 ? ticket.messages[0].message : ''
      const html = await this.edge.render('emails/ticket', {
        ticketId: ticket.id,
        subject: ticket.subject,
        status: ticket.status.toUpperCase(),
        userName: user.name || 'User',
        userEmail: user.email,
        isNew,
        isReply: false,
        message: firstMessage,
        time: ticket.createdAt ? (typeof ticket.createdAt.toISO === 'function' ? ticket.createdAt.toISO() : String(ticket.createdAt)) : new Date().toISOString(),
      })

      const emailSubject = `[Ticket #${ticket.id}] Support Ticket Opened: ${ticket.subject}`

      await transport.sendMail({
        from: fromAddress,
        to: toAddresses,
        subject: emailSubject,
        html,
      })

      logger.info(`Ticket email sent to ${toAddresses} for ticket ${ticket.id}`)
    } finally {
      transport.close()
    }
  }

  /**
   * Send notification email when a new message/reply is posted.
   */
  async sendTicketReplyEmail(ticket: any, replier: User, messageText: string): Promise<void> {
    const userId = ticket.userId
    if (!(await this.isEmailEnabled(userId))) {
      logger.debug(`Email notifications disabled for user ${userId}; skipping ticket email.`)
      return
    }
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost',
      userId
    )

    const recipients = new Set<string>()
    const isOwner = replier.id === ticket.userId

    if (isOwner) {
      const adminEmailSetting = await this.settingsService.get<string>('admin_email', '', userId)
      const globalNotifyEmail = await this.settingsService.get<string>('notification_email', '', userId)
      if (adminEmailSetting) recipients.add(adminEmailSetting)
      if (globalNotifyEmail) recipients.add(globalNotifyEmail)

      if (recipients.size === 0) {
        const admin = await User.query()
          .whereHas('userRoles', (q) => q.whereIn('slug', ['admin', 'super_admin', 'superadmin']))
          .first()
        if (admin?.email) {
          recipients.add(admin.email)
        } else {
          recipients.add(env.get('ADMIN_EMAIL', 'admin@localhost'))
        }
      }
    } else {
      const owner = await User.find(ticket.userId)
      if (owner?.email) {
        recipients.add(owner.email)
      }
    }

    if (recipients.size === 0) return

    const toAddresses = Array.from(recipients).join(', ')
    const smtpHost = await this.settingsService.get<string>('smtp_host', env.get('SMTP_HOST', ''), userId)
    if (!smtpHost) {
      logger.warn(`SMTP host not configured, skipping ticket reply email for Ticket ${ticket.id}`)
      return
    }

    const transport = await this.createTransport(userId)
    try {
      const html = await this.edge.render('emails/ticket', {
        ticketId: ticket.id,
        subject: ticket.subject,
        status: ticket.status.toUpperCase(),
        userName: replier.name || 'User',
        userEmail: replier.email,
        isNew: false,
        isReply: true,
        message: messageText,
        time: new Date().toISOString(),
      })

      const emailSubject = `[Ticket #${ticket.id}] New Reply from ${replier.name || replier.email}`

      await transport.sendMail({
        from: fromAddress,
        to: toAddresses,
        subject: emailSubject,
        html,
      })

      logger.info(`Ticket reply email sent to ${toAddresses} for ticket ${ticket.id}`)
    } finally {
      transport.close()
    }
  }

  /**
   * Send notification email when a ticket status is changed.
   */
  async sendTicketStatusEmail(ticket: any, status: string): Promise<void> {
    const userId = ticket.userId
    if (!(await this.isEmailEnabled(userId))) {
      logger.debug(`Email notifications disabled for user ${userId}; skipping ticket email.`)
      return
    }
    const fromAddress = await this.settingsService.get<string>(
      'smtp_from_address',
      'monitoring@localhost',
      userId
    )

    const recipients = new Set<string>()
    const owner = await User.find(ticket.userId)
    if (owner?.email) {
      recipients.add(owner.email)
    }

    const adminEmailSetting = await this.settingsService.get<string>('admin_email', '', userId)
    const globalNotifyEmail = await this.settingsService.get<string>('notification_email', '', userId)
    if (adminEmailSetting) recipients.add(adminEmailSetting)
    if (globalNotifyEmail) recipients.add(globalNotifyEmail)

    if (recipients.size === 0) return

    const toAddresses = Array.from(recipients).join(', ')
    const smtpHost = await this.settingsService.get<string>('smtp_host', env.get('SMTP_HOST', ''), userId)
    if (!smtpHost) {
      logger.warn(`SMTP host not configured, skipping ticket status email for Ticket ${ticket.id}`)
      return
    }

    const transport = await this.createTransport(userId)
    try {
      const html = await this.edge.render('emails/ticket', {
        ticketId: ticket.id,
        subject: ticket.subject,
        status: status.toUpperCase(),
        userName: '',
        userEmail: '',
        isNew: false,
        isReply: false,
        message: `The status of this ticket has been updated to ${status.toUpperCase()}.`,
        time: new Date().toISOString(),
      })

      const emailSubject = `[Ticket #${ticket.id}] Status Updated: ${status.toUpperCase()}`

      await transport.sendMail({
        from: fromAddress,
        to: toAddresses,
        subject: emailSubject,
        html,
      })

      logger.info(`Ticket status email sent to ${toAddresses} for ticket ${ticket.id}`)
    } finally {
      transport.close()
    }
  }
}

import vine from '@vinejs/vine'

/**
 * Validator for bulk updating application settings
 */
export const updateSettingsValidator = vine.compile(
  vine.object({
    settings: vine.object({
      polling_interval: vine.number().min(10).max(3600).optional(), // scheduler ticks every 10s
      // 0 = keep forever
      data_retention_days: vine.number().min(0).max(365).optional(),
      email_notifications: vine.boolean().optional(),
      notification_email: vine.string().optional(),
      sound_notifications: vine.boolean().optional(),
      dashboard_refresh_rate: vine.number().min(1).max(60).optional(),
      chart_time_window: vine.number().min(10).max(3600).optional(),
      theme: vine.enum(['light', 'dark']).optional(),
      primary_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      secondary_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      app_name: vine.string().maxLength(40).optional(),
      smtp_host: vine.string().optional(),
      smtp_port: vine.number().min(1).max(65535).optional(),
      smtp_username: vine.string().optional(),
      smtp_password: vine.string().optional(),
      smtp_from_address: vine.string().optional(),
      smtp_secure: vine.boolean().optional(),
      ai_train_interval: vine.number().min(0.25).max(168).optional(),
      light_background_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      light_surface_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      dark_background_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      dark_surface_color: vine
        .string()
        .regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/i)
        .optional(),
      font_family: vine.string().optional(),
      border_radius: vine.string().optional(),
    }),
  })
)

/**
 * Validator for acknowleding/resolving incidents
 */
export const updateIncidentStatusValidator = vine.compile(
  vine.object({
    notes: vine.string().trim().maxLength(1000).optional(),
  })
)

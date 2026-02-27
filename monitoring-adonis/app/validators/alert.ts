import vine from '@vinejs/vine'

/**
 * Validator for creating a new alert rule
 */
export const storeAlertValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(3).maxLength(100),
    device_id: vine.number().optional().nullable(),
    metric_type: vine.string().trim(),
    identifier: vine.string().trim().optional().nullable(),
    operator: vine.enum(['gt', 'lt', 'gte', 'lte', 'eq']),
    threshold: vine.number(),
    severity: vine.enum(['info', 'warning', 'critical']),
    is_active: vine.boolean().optional(),
  })
)

/**
 * Validator for updating an existing alert rule
 */
export const updateAlertValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(3).maxLength(100).optional(),
    device_id: vine.number().optional().nullable(),
    metric_type: vine.string().trim().optional(),
    identifier: vine.string().trim().optional().nullable(),
    operator: vine.enum(['gt', 'lt', 'gte', 'lte', 'eq']).optional(),
    threshold: vine.number().optional(),
    severity: vine.enum(['info', 'warning', 'critical']).optional(),
    is_active: vine.boolean().optional(),
  })
)

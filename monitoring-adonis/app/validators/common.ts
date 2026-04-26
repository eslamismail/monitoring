import vine from '@vinejs/vine'

/**
 * Generic validator for list/index query parameters
 */
export const listQueryValidator = vine.compile(
  vine.object({
    page: vine.number().min(1).optional(),
    limit: vine.number().min(-1).optional(), // -1 usually means "all" in this system
    search: vine.string().trim().optional(),
    status: vine.string().trim().optional(),
    level: vine.string().trim().optional(),
    per_page: vine.number().min(1).optional(),
    group: vine.number().optional(),
    device_id: vine.number().optional(),
    severity: vine.string().trim().optional(),
    metric_type: vine.string().trim().optional(),
    exclude_metric_type: vine.string().trim().optional(),
    hours: vine.number().min(1).optional(),
    minutes: vine.number().min(1).optional(),
  })
)

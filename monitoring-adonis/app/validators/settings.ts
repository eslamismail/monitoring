import vine from '@vinejs/vine'

/**
 * Validator for bulk updating application settings
 */
export const updateSettingsValidator = vine.compile(
  vine.object({
    settings: vine.record(vine.any()),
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

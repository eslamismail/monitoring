import vine from '@vinejs/vine'

/**
 * Validator for creating a new device group
 */
export const storeDeviceGroupValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).maxLength(50),
    color: vine
      .string()
      .trim()
      .regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .optional(),
    description: vine.string().trim().maxLength(255).optional(),
  })
)

/**
 * Validator for updating a device group
 */
export const updateDeviceGroupValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).maxLength(50).optional(),
    color: vine
      .string()
      .trim()
      .regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .optional(),
    description: vine.string().trim().maxLength(255).optional(),
  })
)

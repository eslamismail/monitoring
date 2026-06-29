import vine from '@vinejs/vine'

/**
 * Validator for creating a new support ticket (with its initial message)
 */
export const createTicketValidator = vine.compile(
  vine.object({
    subject: vine.string().trim().minLength(3).maxLength(255),
    message: vine.string().trim().minLength(1),
  })
)

/**
 * Validator for adding a reply message to an existing ticket
 */
export const createMessageValidator = vine.compile(
  vine.object({
    message: vine.string().trim().minLength(1),
  })
)

/**
 * Validator for updating the status of a ticket
 */
export const updateTicketStatusValidator = vine.compile(
  vine.object({
    status: vine.enum(['open', 'in_progress', 'resolved', 'closed']),
  })
)

import vine from '@vinejs/vine'

export const createUserValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2),
    email: vine
      .string()
      .trim()
      .email()
      .unique(async (db, value) => {
        const user = await db.from('users').where('email', value).first()
        return !user
      }),
    password: vine.string().minLength(4),
    role: vine.enum(['admin', 'user']).optional(),
  })
)

export const updateUserValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).optional(),
    email: vine
      .string()
      .trim()
      .email()
      .unique(async (db, value, field) => {
        const userId = field.meta.userId
        const user = await db.from('users').whereNot('id', userId).where('email', value).first()
        return !user
      })
      .optional(),
    password: vine.string().minLength(4).optional(),
    role: vine.enum(['admin', 'user']).optional(),
  })
)

export const updateUserSubscriptionValidator = vine.compile(
  vine.object({
    plan_id: vine.number(),
    duration: vine.enum(['monthly', 'yearly']),
  })
)

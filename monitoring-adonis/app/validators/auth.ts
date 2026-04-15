import vine from '@vinejs/vine'

export const registerValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).optional(),
    email: vine
      .string()
      .trim()
      .email()
      .unique(async (db, value) => {
        const user = await db.from('users').where('email', value).first()
        return !user
      }),
    password: vine.string().minLength(4).confirmed(),
  })
)

export const loginValidator = vine.compile(
  vine.object({
    email: vine.string().trim().email(),
    password: vine.string(),
  })
)
export const updateProfileValidator = vine.compile(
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
    password: vine.string().minLength(4).confirmed().optional(),
    ui_settings: vine.object({}).allowUnknownProperties().optional(),
  })
)

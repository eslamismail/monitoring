import { inject } from '@adonisjs/core'
import Setting from '#models/setting'

@inject()
export default class SettingsService {
  /**
   * Returns all settings as a flat { key: value } object.
   * Values are JSON-parsed when possible.
   * Scoped to userId, falling back to global settings for missing keys.
   */
  async getAll(userId?: number): Promise<Record<string, any>> {
    // 1. Fetch global settings
    const globalRows = await Setting.query().whereNull('userId')

    // 2. Fetch user settings if userId is provided
    let userRows: Setting[] = []
    if (userId) {
      userRows = await Setting.query().where('userId', userId)
    }

    const result: Record<string, any> = {}

    // Populate global settings first
    for (const row of globalRows) {
      try {
        result[row.key] = row.value !== null ? JSON.parse(row.value) : null
      } catch {
        result[row.key] = row.value
      }
    }

    // Override with user settings
    for (const row of userRows) {
      try {
        result[row.key] = row.value !== null ? JSON.parse(row.value) : null
      } catch {
        result[row.key] = row.value
      }
    }

    return result
  }

  /**
   * Read a single setting by key, returning defaultValue if not found.
   * Scopes to user first, then global default settings.
   */
  async get<T>(key: string, defaultValue: T, userId?: number): Promise<T> {
    let row
    if (userId) {
      row = await Setting.query().where('key', key).where('userId', userId).first()
    }
    if (!row) {
      row = await Setting.query().where('key', key).whereNull('userId').first()
    }
    if (!row || row.value === null) return defaultValue
    try {
      return JSON.parse(row.value) as T
    } catch {
      return row.value as unknown as T
    }
  }

  /**
   * Upsert multiple key-value settings at once for a user or global config.
   */
  async update(settings: Record<string, any>, userId?: number): Promise<Record<string, any>> {
    for (const [key, value] of Object.entries(settings)) {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value)

      if (userId) {
        await Setting.updateOrCreate(
          { key, userId },
          { key, userId, value: serialized }
        )
      } else {
        await Setting.updateOrCreate(
          { key, userId: null },
          { key, userId: null, value: serialized }
        )
      }
    }

    return this.getAll(userId)
  }
}


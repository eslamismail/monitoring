import { inject } from '@adonisjs/core'
import Setting from '#models/setting'

@inject()
export default class SettingsService {
  /**
   * Returns all settings as a flat { key: value } object.
   * Values are JSON-parsed when possible.
   */
  async getAll(): Promise<Record<string, any>> {
    const rows = await Setting.all()
    const result: Record<string, any> = {}

    for (const row of rows) {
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
   */
  async get<T>(key: string, defaultValue: T): Promise<T> {
    const row = await Setting.findBy('key', key)
    if (!row || row.value === null) return defaultValue
    try {
      return JSON.parse(row.value) as T
    } catch {
      return row.value as unknown as T
    }
  }

  /**
   * Upsert multiple key-value settings at once.
   */
  async update(settings: Record<string, any>): Promise<Record<string, any>> {
    for (const [key, value] of Object.entries(settings)) {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value)

      await Setting.updateOrCreate({ key }, { key, value: serialized })
    }

    return this.getAll()
  }
}

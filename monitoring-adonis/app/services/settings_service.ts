import { inject } from '@adonisjs/core'

@inject()
export default class SettingsService {
  /**
   * Returns all settings as a flat { key: value } object.
   * Values are JSON-parsed when possible.
   */
  async getAll(): Promise<Record<string, any>> {
    const { default: SettingModel } = await import('#models/setting')
    const rows = await SettingModel.all()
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
    const { default: SettingModel } = await import('#models/setting')
    const row = await SettingModel.findBy('key', key)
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
    const { default: SettingModel } = await import('#models/setting')
    for (const [key, value] of Object.entries(settings)) {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value)

      await SettingModel.updateOrCreate({ key }, { key, value: serialized })
    }

    return this.getAll()
  }
}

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
   * Resolve one setting for every user in a single query.
   * Returns the global value plus a Map of per-user overrides (userId -> value).
   */
  async getPerUser<T>(
    key: string,
    defaultValue: T
  ): Promise<{ global: T; byUser: Map<number, T> }> {
    const rows = await Setting.query().where('key', key)
    const parse = (v: string | null): T => {
      if (v === null) return defaultValue
      try {
        return JSON.parse(v) as T
      } catch {
        return v as unknown as T
      }
    }
    let global = defaultValue
    const byUser = new Map<number, T>()
    for (const row of rows) {
      if (row.userId === null || row.userId === undefined) global = parse(row.value)
      else byUser.set(row.userId, parse(row.value))
    }
    return { global, byUser }
  }

  /**
   * Upsert multiple key-value settings at once for a user or global config.
   */
  async update(settings: Record<string, any>, userId?: number): Promise<Record<string, any>> {
    for (const [key, value] of Object.entries(settings)) {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value)

      if (userId) {
        await Setting.updateOrCreate({ key, userId }, { key, userId, value: serialized })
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

/** Scheduler ticks every 10s, so anything lower can't be honoured. */
export const MIN_POLLING_INTERVAL_SECONDS = 10
export const MAX_POLLING_INTERVAL_SECONDS = 3600

/** Coerce a stored polling interval (may be a string or garbage) into a valid number of seconds. */
export function normalizePollingInterval(value: unknown, fallback: number): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(
    MAX_POLLING_INTERVAL_SECONDS,
    Math.max(MIN_POLLING_INTERVAL_SECONDS, Math.round(n))
  )
}

/**
 * Coerce a stored retention value into days.
 * Returns null for 0/negative = "keep forever" (previously 0 produced cutoff=now and wiped ALL metrics).
 */
export function normalizeRetentionDays(value: unknown, fallback = 30): number | null {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  if (n <= 0) return null
  return Math.min(365, Math.max(1, Math.round(n)))
}

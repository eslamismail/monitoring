import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

export interface LatestMetricInput {
  device_id: number
  metric_type: string
  identifier?: string | null
  value: number | string
  unit?: string | null
  metadata?: any
  collected_at: DateTime | Date | string
}

function toSqlDate(v: DateTime | Date | string): string {
  const dt =
    v instanceof DateTime
      ? v
      : v instanceof Date
        ? DateTime.fromJSDate(v)
        : DateTime.fromISO(v).isValid
          ? DateTime.fromISO(v)
          : DateTime.fromSQL(v)
  return dt.toFormat('yyyy-MM-dd HH:mm:ss')
}

/**
 * Maintains `metrics_latest` (one row per device/type/identifier).
 * Never overwrites a newer sample with an older one, so out-of-order flushes are safe.
 */
export async function upsertLatestMetrics(
  rows: LatestMetricInput[],
  client: TransactionClientContract | typeof db = db
) {
  if (rows.length === 0) return

  // Keep only the newest row per key inside this batch.
  const newest = new Map<string, any>()
  for (const r of rows) {
    const identifierKey = r.identifier ?? ''
    const collectedAt = toSqlDate(r.collected_at)
    const key = `${r.device_id}|${r.metric_type}|${identifierKey}`
    const prev = newest.get(key)
    if (!prev || prev.collected_at <= collectedAt) {
      newest.set(key, {
        device_id: r.device_id,
        metric_type: r.metric_type,
        identifier_key: identifierKey,
        identifier: r.identifier ?? null,
        value: r.value,
        unit: r.unit ?? null,
        metadata:
          r.metadata == null
            ? null
            : typeof r.metadata === 'string'
              ? r.metadata
              : JSON.stringify(r.metadata),
        collected_at: collectedAt,
      })
    }
  }

  const list = [...newest.values()]
  const CHUNK = 500
  for (let i = 0; i < list.length; i += CHUNK) {
    const chunk = list.slice(i, i + CHUNK)
    const placeholders = chunk.map(() => '(?,?,?,?,?,?,?,?)').join(',')
    const bindings = chunk.flatMap((r) => [
      r.device_id,
      r.metric_type,
      r.identifier_key,
      r.identifier,
      r.value,
      r.unit,
      r.metadata,
      r.collected_at,
    ])
    // collected_at must be assigned LAST: MySQL evaluates SET left-to-right with updated values.
    await client.rawQuery(
      `INSERT INTO metrics_latest
         (device_id, metric_type, identifier_key, identifier, value, unit, metadata, collected_at)
       VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE
         identifier = IF(VALUES(collected_at) >= collected_at, VALUES(identifier), identifier),
         value      = IF(VALUES(collected_at) >= collected_at, VALUES(value), value),
         unit       = IF(VALUES(collected_at) >= collected_at, VALUES(unit), unit),
         metadata   = IF(VALUES(collected_at) >= collected_at, VALUES(metadata), metadata),
         metric_id  = IF(VALUES(collected_at) >= collected_at, NULL, metric_id),
         collected_at = GREATEST(collected_at, VALUES(collected_at))`,
      bindings
    )
  }
}

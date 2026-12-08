import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/** Granularities kept in `metrics_rollups`. */
export const ROLLUP_BUCKETS = [300, 3600] as const

export interface RollupInput {
  device_id: number
  metric_type: string
  identifier?: string | null
  value: number | string
  collected_at: DateTime | Date | string
}

function toDateTime(v: DateTime | Date | string): DateTime {
  if (v instanceof DateTime) return v
  if (v instanceof Date) return DateTime.fromJSDate(v)
  const iso = DateTime.fromISO(v)
  return iso.isValid ? iso : DateTime.fromSQL(v)
}

/**
 * Bucket start as a wall-clock SQL string, in the same zone/format the raw row's collected_at
 * is written with, so it lines up with the `interval_start` virtual column used by the backfill.
 */
function bucketStart(dt: DateTime, seconds: number): string {
  if (seconds === 3600) return dt.toFormat('yyyy-MM-dd HH:00:00')
  const minute = dt.minute - (dt.minute % 5)
  return `${dt.toFormat('yyyy-MM-dd HH')}:${String(minute).padStart(2, '0')}:00`
}

/**
 * Adds a batch of raw samples to `metrics_rollups` (5-minute and hourly buckets).
 * Additive: call it exactly once per raw row written to `metrics`, in the same transaction,
 * so a failed flush (which is retried) never double counts.
 */
export async function upsertRollups(
  rows: RollupInput[],
  client: TransactionClientContract | typeof db = db
) {
  if (rows.length === 0) return

  const buckets = new Map<
    string,
    {
      device_id: number
      bucket_seconds: number
      bucket_start: string
      metric_type: string
      identifier_key: string
      identifier: string | null
      sum: number
      count: number
      min: number
      max: number
    }
  >()

  for (const r of rows) {
    const value = Number(r.value)
    if (!Number.isFinite(value)) continue
    const dt = toDateTime(r.collected_at)
    if (!dt.isValid) continue
    const identifierKey = r.identifier ?? ''

    for (const seconds of ROLLUP_BUCKETS) {
      const start = bucketStart(dt, seconds)
      const key = `${r.device_id}|${seconds}|${start}|${r.metric_type}|${identifierKey}`
      const b = buckets.get(key)
      if (b) {
        b.sum += value
        b.count++
        if (value < b.min) b.min = value
        if (value > b.max) b.max = value
      } else {
        buckets.set(key, {
          device_id: r.device_id,
          bucket_seconds: seconds,
          bucket_start: start,
          metric_type: r.metric_type,
          identifier_key: identifierKey,
          identifier: r.identifier ?? null,
          sum: value,
          count: 1,
          min: value,
          max: value,
        })
      }
    }
  }

  const list = [...buckets.values()]
  const CHUNK = 500
  for (let i = 0; i < list.length; i += CHUNK) {
    const chunk = list.slice(i, i + CHUNK)
    const placeholders = chunk.map(() => '(?,?,?,?,?,?,?,?,?,?)').join(',')
    const bindings = chunk.flatMap((b) => [
      b.device_id,
      b.bucket_seconds,
      b.bucket_start,
      b.metric_type,
      b.identifier_key,
      b.identifier,
      b.sum,
      b.count,
      b.min,
      b.max,
    ])
    await client.rawQuery(
      `INSERT INTO metrics_rollups
         (device_id, bucket_seconds, bucket_start, metric_type, identifier_key, identifier,
          value_sum, sample_count, value_min, value_max)
       VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE
         value_sum    = value_sum + VALUES(value_sum),
         sample_count = sample_count + VALUES(sample_count),
         value_min    = LEAST(value_min, VALUES(value_min)),
         value_max    = GREATEST(value_max, VALUES(value_max))`,
      bindings
    )
  }
}

import { inject } from '@adonisjs/core'
import Device from '#models/device'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'
import logger from '@adonisjs/core/services/logger'

@inject()
export default class DatabaseCollector implements MetricCollector {
  constructor(private protocol: ProtocolResolver) {}

  getType(): string {
    return MetricType.DATABASE
  }

  supports(device: Device): boolean {
    return !!device.db_monitor
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const results = await this.collectAll(device, force)
    return results.length > 0 ? results[0] : null
  }

  async collectAll(device: Device, force?: boolean): Promise<CollectorResult[]> {
    const allResults: CollectorResult[] = []
    const protocolService = this.protocol.resolve(device)

    // 1. Collect Secondary Databases from device_databases table
    await device.load('databases')
    const activeDBs = (device.databases || []).filter((db) => db.is_active)

    // 2. Collect Primary Database (if enabled and NOT already in secondary list)
    console.log(`[DEBUG] DB Monitor: ${device.db_monitor} (Type: ${typeof device.db_monitor})`);
    if (device.db_monitor) {
      const normalizeHost = (h: string | null | undefined) => (h === 'localhost' ? '127.0.0.1' : h)
      const isAlreadyInSecondary = activeDBs.some(
        (s) =>
          normalizeHost(s.db_host) === normalizeHost(device.db_host) &&
          Number(s.db_port) === Number(device.db_port)
      )
      console.log(`[DEBUG] isAlreadyInSecondary: ${isAlreadyInSecondary}`);

      if (!isAlreadyInSecondary) {
        try {
          const metrics = await protocolService.getDatabaseMetrics(device, force)
          if (Array.isArray(metrics)) {
            // Use "primary" as the prefix for the main database
            allResults.push(
              ...metrics.map((m) => ({
                value: m.value,
                unit: m.unit,
                identifier: `primary:${m.identifier}`,
                metadata: {
                  ...m.metadata,
                  db_label: 'Primary Database',
                  is_primary: true,
                  db_type: device.db_type,
                },
              }))
            )
          }
        } catch (err: any) {
          logger.error(`Primary database collection failed for device ${device.id}: ${err.message}`)
        }
      } else {
        logger.debug(
          `Skipping primary database collection for device ${device.id} as it is already defined in secondary databases.`
        )
      }
    }

    if (activeDBs.length > 0) {
      for (const dbConfig of activeDBs) {
        try {
          const metrics = await protocolService.getDatabaseMetricsForConfig(device, dbConfig, force)
          if (Array.isArray(metrics)) {
            // Prefix identifiers with db label slug
            const prefix = dbConfig.label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '')
            allResults.push(
              ...metrics.map((m) => ({
                value: m.value,
                unit: m.unit,
                identifier: `${prefix}:${m.identifier}`,
                metadata: {
                  ...m.metadata,
                  db_config_id: dbConfig.id,
                  db_label: dbConfig.label,
                  db_type: dbConfig.db_type,
                },
              }))
            )
          }
        } catch (err: any) {
          logger.error(
            `Secondary database collection failed for device ${device.id} config "${dbConfig.label}": ${err.message}`
          )
        }
      }
    }

    return allResults
  }
}

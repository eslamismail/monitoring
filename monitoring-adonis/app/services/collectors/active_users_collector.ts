import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import Device from '#models/device'

import DeviceActiveUser from '#models/device_active_user'
import { MetricType } from '../../enums/metric_type.js'
import { CollectorResult, MetricCollector } from '#services/collectors/collector_interface'
import ProtocolResolver from '#services/protocol_resolver'
import IpService from '#services/ip_service'

@inject()
export default class ActiveUsersCollector implements MetricCollector {
  constructor(
    private protocol: ProtocolResolver,
    private ipService: IpService
  ) {}

  getType(): string {
    return MetricType.ACTIVE_USERS
  }

  supports(_device: Device): boolean {
    return true
  }

  async collect(device: Device, force?: boolean): Promise<CollectorResult | null> {
    const results = await this.collectAll(device, force)
    return results.length > 0 ? results[0] : null
  }

  async collectAll(device: Device, force?: boolean): Promise<CollectorResult[]> {
    const connections = await this.protocol.resolve(device).getActiveUsers(device, force)

    if (!Array.isArray(connections)) {
      return []
    }

    // Synchronize with database
    try {
      // 1. Gather IPs that need geo lookup and build cache
      const ipsToLookup: string[] = []
      const existingGeoCache = new Map<string, any>()

      for (const conn of connections) {
        if (!conn.ip || conn.ip === 'unknown' || this.ipService.isPrivate(conn.ip)) continue

        if (!existingGeoCache.has(conn.ip)) {
          // Set to null first to prevent duplicate DB queries for the same IP in this loop
          existingGeoCache.set(conn.ip, null)

          const existingGeo = await DeviceActiveUser.query()
            .where('ip_address', conn.ip)
            .andWhere((q) => {
              q.whereNotNull('city').orWhereNotNull('latitude')
            })
            .first()

          if (existingGeo) {
            existingGeoCache.set(conn.ip, {
              city: existingGeo.city,
              region: existingGeo.region,
              country: existingGeo.country,
              country_code: existingGeo.country_code,
              isp: existingGeo.isp,
              reverse_dns: existingGeo.reverse_dns,
              latitude: existingGeo.latitude,
              longitude: existingGeo.longitude,
            })
          } else {
            ipsToLookup.push(conn.ip)
          }
        }
      }

      // 2. Batch lookup missing IPs
      const batchResults =
        ipsToLookup.length > 0 ? await this.ipService.batchLookup(ipsToLookup) : new Map()

      // 3. Prepare data for database insertion
      const now = DateTime.now()
      const syncData = connections
        .filter((conn) => conn.ip && conn.ip !== 'unknown')
        .filter((conn) => {
          if (!conn.state) return true
          const s = conn.state.toUpperCase()
          // Filter out closed/closing states like TIME_WAIT, CLOSE_WAIT, FIN_WAIT, etc.
          return ![
            'TIME_WAIT',
            'CLOSE_WAIT',
            'FIN_WAIT1',
            'FIN_WAIT2',
            'LAST_ACK',
            'CLOSING',
            'CLOSED',
          ].includes(s)
        })
        .map((conn) => {
          let geoData: any = {}
          if (!this.ipService.isPrivate(conn.ip)) {
            const cached = existingGeoCache.get(conn.ip)
            if (cached) {
              geoData = cached
            } else {
              const lookup = batchResults.get(conn.ip)
              if (lookup) {
                geoData = {
                  city: lookup.city || null,
                  region: lookup.regionName || null,
                  country: lookup.country || null,
                  country_code: lookup.countryCode || null,
                  isp: lookup.isp || null,
                  reverse_dns: lookup.reverse || null,
                  latitude: lookup.lat !== undefined ? lookup.lat : null,
                  longitude: lookup.lon !== undefined ? lookup.lon : null,
                }
              }
            }
          }

          return {
            device_id: device.id,
            ip_address: conn.ip,
            local_port: Number(conn.local_port) || 0,
            remote_port: Number(conn.remote_port) || 0,
            protocol: conn.protocol || null,
            city: geoData.city || null,
            region: geoData.region || null,
            country: geoData.country || null,
            country_code: geoData.country_code || null,
            isp: geoData.isp || null,
            reverse_dns: geoData.reverse_dns || null,
            latitude: geoData.latitude !== undefined ? geoData.latitude : null,
            longitude: geoData.longitude !== undefined ? geoData.longitude : null,
            state: conn.state || null,
            process_name: conn.process_name || null,
            last_access: now,
            is_active: true,
          }
        })

      // Deduplicate connections by composite unique key (ip_address, local_port, remote_port, protocol)
      const uniqueRecordsMap = new Map<string, any>()
      for (const item of syncData) {
        const key = `${item.ip_address}_${item.local_port}_${item.remote_port}_${item.protocol}`
        if (!uniqueRecordsMap.has(key)) {
          uniqueRecordsMap.set(key, item)
        }
      }
      const recordsToInsert = Array.from(uniqueRecordsMap.values())

      // 4. Synchronize with database: delete old connections for this device and insert current active connections
      let retries = 3
      while (retries > 0) {
        try {
          await db.transaction(async (trx) => {
            // Delete all previous connections for this device so only currently active connections remain
            await DeviceActiveUser.query({ client: trx })
              .where('device_id', device.id)
              .delete()

            // Insert new active connections in chunks
            if (recordsToInsert.length > 0) {
              for (let i = 0; i < recordsToInsert.length; i += 100) {
                const chunk = recordsToInsert.slice(i, i + 100)
                await DeviceActiveUser.createMany(chunk, { client: trx })
              }
            }
          })
          break // Success
        } catch (err: any) {
          if (err.message.toLowerCase().includes('deadlock') && retries > 1) {
            retries--
            logger.warn(
              `[ActiveUsersCollector] Deadlock detected for device ${device.id}. Retrying... (${3 - retries}/3)`
            )
            await new Promise((resolve) => setTimeout(resolve, 500 * (3 - retries)))
            continue
          }
          throw err
        }
      }
    } catch (err: any) {
      logger.error(`Failed to sync active connections for device ${device.id}: ${err.message}`)
    }

    const httpUsers = connections.filter((c) => {
      const lp = Number(c.local_port)
      const rp = Number(c.remote_port)
      return lp === 80 || rp === 80
    }).length

    const httpsUsers = connections.filter((c) => {
      const lp = Number(c.local_port)
      const rp = Number(c.remote_port)
      return lp === 443 || rp === 443
    }).length

    logger.debug(
      `[ActiveUsersCollector] Device ${device.id}: Total=${connections.length}, HTTP=${httpUsers}, HTTPS=${httpsUsers}`
    )

    return [
      {
        value: connections.length,
        unit: 'connections',
      },
      {
        value: httpUsers,
        unit: 'connections',
        identifier: 'port_80',
        metadata: { type: MetricType.HTTP_USERS },
      },
      {
        value: httpsUsers,
        unit: 'connections',
        identifier: 'port_443',
        metadata: { type: MetricType.HTTPS_USERS },
      },
    ]
  }
}

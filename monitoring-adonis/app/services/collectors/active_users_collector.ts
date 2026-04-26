import { inject } from '@adonisjs/core'
import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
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

  async collect(device: Device): Promise<CollectorResult | null> {
    const results = await this.collectAll(device)
    return results.length > 0 ? results[0] : null
  }

  async collectAll(device: Device): Promise<CollectorResult[]> {
    const connections = await this.protocol.resolve(device).getActiveUsers(device)

    if (!Array.isArray(connections)) {
      return []
    }

    // Synchronize with database
    try {
      // Mark all as inactive first for this device
      await DeviceActiveUser.query().where('device_id', device.id).update({ is_active: false })

      // Gather IPs that need geo lookup
      const ipsToLookup: string[] = []
      const existingGeoCache = new Map<string, any>()

      for (const conn of connections) {
        if (!conn.ip || conn.ip === 'unknown' || this.ipService.isPrivate(conn.ip)) continue

        if (!existingGeoCache.has(conn.ip)) {
          const existingGeo = await DeviceActiveUser.query()
            .where('ip_address', conn.ip)
            .whereNotNull('city')
            .orWhereNotNull('latitude') // Ensure we have coordinates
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

      // Batch lookup missing IPs
      const batchResults =
        ipsToLookup.length > 0 ? await this.ipService.batchLookup(ipsToLookup) : new Map()

      // Update or create active entries
      const now = DateTime.now()
      for (const conn of connections) {
        if (!conn.ip || conn.ip === 'unknown' || this.ipService.isPrivate(conn.ip)) continue

        logger.debug(
          `[ActiveUsersCollector] Syncing connection for device ${device.id}: ${conn.ip}:${conn.local_port} -> ${conn.remote_port}`
        )

        const localPort = Number(conn.local_port) || 0
        const remotePort = Number(conn.remote_port) || 0

        let geoData = {}
        if (existingGeoCache.has(conn.ip)) {
          logger.debug(`[ActiveUsersCollector] Using cached geo for ${conn.ip}`)
          geoData = existingGeoCache.get(conn.ip)
        } else {
          const lookup = batchResults.get(conn.ip)
          if (lookup) {
            logger.debug(
              `[ActiveUsersCollector] Enriched ${conn.ip} with lat: ${lookup.lat}, lon: ${lookup.lon}`
            )
            geoData = {
              city: lookup.city,
              region: lookup.regionName,
              country: lookup.country,
              country_code: lookup.countryCode,
              isp: lookup.isp,
              reverse_dns: lookup.reverse,
              latitude: lookup.lat,
              longitude: lookup.lon,
            }
          }
        }

        await DeviceActiveUser.updateOrCreate(
          {
            device_id: device.id,
            ip_address: conn.ip,
            local_port: localPort,
            remote_port: remotePort,
            protocol: conn.protocol,
          },
          {
            ...geoData,
            state: conn.state,
            process_name: conn.process_name,
            last_access: now,
            is_active: true,
          }
        )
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

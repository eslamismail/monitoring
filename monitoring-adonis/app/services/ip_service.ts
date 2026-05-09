import got from 'got'
import logger from '@adonisjs/core/services/logger'

export interface IpInfo {
  status: 'success' | 'fail'
  continent?: string
  continentCode?: string
  country?: string
  countryCode?: string
  region?: string
  regionName?: string
  city?: string
  district?: string
  zip?: string
  lat?: number
  lon?: number
  timezone?: string
  offset?: number
  currency?: string
  isp?: string
  org?: string
  as?: string
  asname?: string
  reverse?: string
  mobile?: boolean
  proxy?: boolean
  hosting?: boolean
  query?: string
  message?: string
}

export default class IpService {
  private cache: Map<string, IpInfo> = new Map()

  /**
   * Cleans an IP address by removing brackets and IPv4-mapped IPv6 prefixes.
   */
  public cleanIp(ip: string): string {
    let clean = ip.trim()
    if (clean.startsWith('[') && clean.endsWith(']')) {
      clean = clean.slice(1, -1)
    }
    if (clean.startsWith('::ffff:')) {
      clean = clean.substring(7)
    }
    return clean
  }

  /**
   * Look up geolocation info for an IP address.
   * Uses ip-api.com (Free tier: 45 requests per minute).
   */
  async lookup(ip: string): Promise<IpInfo | null> {
    const clean = this.cleanIp(ip)

    if (!clean || clean === 'unknown' || this.isPrivate(clean)) {
      return null
    }

    if (this.cache.has(clean)) {
      return this.cache.get(clean)!
    }

    try {
      logger.debug(`[IpService] Looking up geo info for IP: ${clean}`)
      const response = await got
        .get(
          `http://ip-api.com/json/${clean}?fields=status,message,continent,continentCode,country,countryCode,region,regionName,city,district,zip,lat,lon,timezone,offset,currency,isp,org,as,asname,reverse,mobile,proxy,hosting,query`
        )
        .json<IpInfo>()

      if (response.status === 'success') {
        this.cache.set(clean, response)
        // Simple cache cleanup to prevent memory leaks if it grows too large
        if (this.cache.size > 1000) {
          const firstKey = this.cache.keys().next().value
          if (firstKey) this.cache.delete(firstKey)
        }
        return response
      } else {
        logger.warn(`[IpService] API returned failure for ${clean}: ${JSON.stringify(response)}`)
      }
    } catch (err: any) {
      logger.error(`[IpService] Failed to lookup IP ${clean}: ${err.message}`)
    }
    return null
  }

  /**
   * Batch look up geolocation info for multiple IP addresses.
   * Uses ip-api.com batch endpoint (Free tier: 15 requests per minute, max 100 per batch).
   */
  async batchLookup(ips: string[]): Promise<Map<string, IpInfo>> {
    const results = new Map<string, IpInfo>()
    const toLookup = new Set<string>()

    for (const rawIp of ips) {
      const clean = this.cleanIp(rawIp)
      if (!clean || clean === 'unknown' || this.isPrivate(clean)) {
        continue
      }
      if (this.cache.has(clean)) {
        results.set(rawIp, this.cache.get(clean)!)
      } else {
        toLookup.add(clean)
      }
    }

    const lookupArray = Array.from(toLookup)
    if (lookupArray.length === 0) {
      return results
    }

    for (let i = 0; i < lookupArray.length; i += 100) {
      const chunk = lookupArray.slice(i, i + 100)
      try {
        logger.debug(`[IpService] Batch looking up geo info for ${chunk.length} IPs`)
        const response = await got
          .post(
            'http://ip-api.com/batch?fields=status,message,continent,continentCode,country,countryCode,region,regionName,city,district,zip,lat,lon,timezone,offset,currency,isp,org,as,asname,reverse,mobile,proxy,hosting,query',
            {
              json: chunk,
            }
          )
          .json<IpInfo[]>()

        for (const item of response) {
          if (item.status === 'success' && item.query) {
            this.cache.set(item.query, item)
          } else {
            logger.warn(
              `[IpService] Batch API returned failure for ${item.query}: ${JSON.stringify(item)}`
            )
          }
        }
      } catch (err: any) {
        logger.error(`[IpService] Failed batch lookup: ${err.message}`)
      }
    }

    // Cleanup cache
    if (this.cache.size > 1000) {
      const excess = this.cache.size - 1000
      let count = 0
      for (const key of this.cache.keys()) {
        this.cache.delete(key)
        count++
        if (count >= excess) break
      }
    }

    // Map back to original IPs
    for (const rawIp of ips) {
      const clean = this.cleanIp(rawIp)
      if (this.cache.has(clean)) {
        results.set(rawIp, this.cache.get(clean)!)
      }
    }

    return results
  }

  /**
   * Check if an IP address is private/local.
   */
  public isPrivate(ip: string): boolean {
    const clean = this.cleanIp(ip)
    return (
      clean === '127.0.0.1' ||
      clean === '::1' ||
      clean.startsWith('192.168.') ||
      clean.startsWith('10.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(clean) ||
      clean === 'localhost' ||
      clean.startsWith('fe80:')
    )
  }
}

import got from 'got'
import logger from '@adonisjs/core/services/logger'

export interface IpInfo {
  status: 'success' | 'fail'
  country?: string
  countryCode?: string
  regionName?: string
  city?: string
  isp?: string
  lat?: number
  lon?: number
  query?: string
}

export default class IpService {
  private cache: Map<string, IpInfo> = new Map()

  /**
   * Look up geolocation info for an IP address.
   * Uses ip-api.com (Free tier: 45 requests per minute).
   */
  async lookup(ip: string): Promise<IpInfo | null> {
    if (!ip || ip === 'unknown' || this.isPrivate(ip)) {
      return null
    }

    if (this.cache.has(ip)) {
      return this.cache.get(ip)!
    }

    try {
      logger.debug(`[IpService] Looking up geo info for IP: ${ip}`)
      const response = await got.get(`http://ip-api.com/json/${ip}?fields=status,message,country,countryCode,regionName,city,isp,lat,lon,query`).json<IpInfo>()

      
      if (response.status === 'success') {
        this.cache.set(ip, response)
        // Simple cache cleanup to prevent memory leaks if it grows too large
        if (this.cache.size > 1000) {
          const firstKey = this.cache.keys().next().value
          if (firstKey) this.cache.delete(firstKey)
        }
        return response
      } else {
        logger.warn(`[IpService] API returned failure for ${ip}: ${JSON.stringify(response)}`)
      }
    } catch (err: any) {
      logger.error(`[IpService] Failed to lookup IP ${ip}: ${err.message}`)
    }
    return null
  }

  /**
   * Check if an IP address is private/local.
   */
  private isPrivate(ip: string): boolean {
    return (
      ip === '127.0.0.1' ||
      ip === '::1' ||
      ip.startsWith('192.168.') ||
      ip.startsWith('10.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip) ||
      ip === 'localhost' ||
      ip.startsWith('fe80:')
    )
  }
}

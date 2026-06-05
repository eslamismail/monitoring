import { inject } from '@adonisjs/core'
import { HttpContext } from '@adonisjs/core/http'
import IpService from '#services/ip_service'
import BaseController from '#controllers/base_controller'

@inject()
export default class ToolsController extends BaseController {
  constructor(private ipService: IpService) {
    super()
  }

  /**
   * Look up geolocation info for a given IP address.
   */
  async ipLookup(ctx: HttpContext) {
    const ip = ctx.request.input('ip')

    if (!ip) {
      return this.error(ctx, 'IP address is required', 400)
    }

    const data = await this.ipService.lookup(ip)

    if (!data) {
      return this.error(ctx, 'Failed to retrieve info for this IP or it is a private IP', 404)
    }

    return this.success(ctx, data)
  }

  /**
   * Speedtest: Ping endpoint
   */
  async speedtestPing(ctx: HttpContext) {
    return ctx.response.send('pong')
  }

  /**
   * Speedtest: Download endpoint
   */
  async speedtestDownload(ctx: HttpContext) {
    const sizeStr = ctx.request.input('size', '10485760')
    const size = parseInt(sizeStr, 10) || 10485760
    const buffer = Buffer.alloc(Math.min(size, 104857600)) // Max 100MB
    return ctx.response.header('Content-Type', 'application/octet-stream').send(buffer)
  }

  /**
   * Speedtest: Upload endpoint
   */
  async speedtestUpload(ctx: HttpContext) {
    const req = ctx.request.request
    
    // Manually consume the request body stream to ensure we wait 
    // for the full upload before returning a response.
    return new Promise<void>((resolve, reject) => {
      req.on('data', () => {
        // discard data chunk
      })

      req.on('end', () => {
        ctx.response.send('ok')
        resolve()
      })

      req.on('error', (err) => {
        ctx.response.status(500).send('error')
        reject(err)
      })
    })
  }
}

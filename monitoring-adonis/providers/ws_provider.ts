import ws from '#services/ws_service'
import type { ApplicationService } from '@adonisjs/core/types'

/**
 * Provider to boot the WebSocket server.
 */
export default class WsProvider {
  constructor(protected app: ApplicationService) {}

  /**
   * The process has been started. We wait for the next tick
   * to ensure the HTTP server is ready before booting Socket.IO.
   */
  async ready() {
    process.nextTick(() => {
      ws.boot()
    })
  }
}

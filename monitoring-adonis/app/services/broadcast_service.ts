// import ws from '#services/ws_service'
import logger from '@adonisjs/core/services/logger'
import env from '#start/env'

function internalBroadcastUrl(): string {
  const configured = env.get('INTERNAL_BROADCAST_URL')
  if (configured?.trim()) {
    return configured.replace(/\/$/, '')
  }
  const port = env.get('PORT')
  const host = env.get('HOST') || '127.0.0.1'
  return `http://${host}:${port}`
}

function internalBroadcastHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const secret = env.get('INTERNAL_BROADCAST_SECRET')
  if (secret) {
    headers['x-internal-broadcast-secret'] = secret
  }
  return headers
}

/**
 * Centralized WebSocket broadcast service.
 *
 * Handles the decision between native Socket.IO emit (when running in
 * the web server process) and IPC-based HTTP relay (when running in a
 * background CLI process such as `monitoring:collect --watch`).
 */
export default class BroadcastService {
  /**
   * Emit an event to a specific Socket.IO room.
   *
   * When running inside the web process the event is emitted directly.
   * When running in a background process (e.g. ace commands) the payload
   * is forwarded to the web server via an internal HTTP endpoint.
   */
  async emit(room: string, event: string, payload: any = {}): Promise<void> {
    const app = await import('@adonisjs/core/services/app').then((m) => m.default)
    const isBackgroundJob = app.getEnvironment() !== 'web'

    if (isBackgroundJob) {
      try {
        await fetch(`${internalBroadcastUrl()}/api/internal/broadcast`, {
          method: 'POST',
          headers: internalBroadcastHeaders(),
          body: JSON.stringify({ room, event, payload }),
        })
        logger.debug(`[BroadcastService] IPC relay → room: ${room}, event: ${event}`)
      } catch (err: any) {
        if (err.message.includes('fetch failed') || err.code === 'ECONNREFUSED') {
          logger.debug(`[BroadcastService] Monitoring server offline; skipping real-time relay.`)
        } else {
          logger.error(`[BroadcastService] IPC broadcast failed: ${err.message}`)
        }
      }
    } else {
      const ws = (await import('#services/ws_service')).default
      const target = await ws.to(room)
      target?.emit(event, payload)
      logger.debug(`[BroadcastService] Native WS emit → room: ${room}, event: ${event}`)
    }
  }

  /**
   * Emit an event to ALL connected clients (no room filtering).
   */
  async broadcast(event: string, payload: any = {}): Promise<void> {
    const userId = payload?.user_id || payload?.userId
    if (userId) {
      return this.emitToUser(userId, event, payload)
    }

    // Safety: warn when global broadcast is used without a user_id — this may cause data leakage
    logger.warn(
      `[BroadcastService] Global broadcast without user_id → event: ${event}. ` +
        `Consider using emitToUser() to prevent cross-user data leakage.`
    )

    const app = await import('@adonisjs/core/services/app').then((m) => m.default)
    const isBackgroundJob = app.getEnvironment() !== 'web'

    if (isBackgroundJob) {
      try {
        await fetch(`${internalBroadcastUrl()}/api/internal/broadcast`, {
          method: 'POST',
          headers: internalBroadcastHeaders(),
          body: JSON.stringify({ room: null, event, payload }),
        })
      } catch (err: any) {
        if (err.message.includes('fetch failed') || err.code === 'ECONNREFUSED') {
          logger.debug(`[BroadcastService] Monitoring server offline; skipping real-time relay.`)
        } else {
          logger.error(`[BroadcastService] IPC broadcast failed: ${err.message}`)
        }
      }
    } else {
      const ws = (await import('#services/ws_service')).default
      ws.broadcast(event, payload)
    }
  }

  /**
   * Emit a device-scoped event to that device's own channel (room:device:{id}).
   * Only sockets authorized for the device (its owner and admins) are in it.
   */
  async emitToDevice(
    device: number | string | { id: number | string },
    event: string,
    payload: any
  ): Promise<void> {
    const id = typeof device === 'object' ? device.id : device
    return this.emit(`room:device:${id}`, event, { device_id: Number(id), ...payload })
  }

  /**
   * Convenience method to emit to a user-specific room.
   */
  async emitToUser(
    user: number | string | { id: number | string },
    event: string,
    payload: any
  ): Promise<void> {
    const id = typeof user === 'object' ? user.id : user
    return this.emit(`room:user:${id}`, event, payload)
  }
}

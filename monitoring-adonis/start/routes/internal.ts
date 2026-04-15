import router from '@adonisjs/core/services/router'
import env from '#start/env'
import { middleware } from '#start/kernel'

router
  .post('/api/internal/broadcast', async ({ request, response }) => {
    const ip = request.ip()
    const allowed = ['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']
    if (!allowed.includes(ip)) {
      return response.unauthorized({ message: 'Unauthorized IPC' })
    }

    const secret = env.get('INTERNAL_BROADCAST_SECRET')
    if (secret) {
      const provided = request.header('x-internal-broadcast-secret')
      if (provided !== secret) {
        return response.unauthorized({ message: 'Invalid internal secret' })
      }
    }

    const { room, event, payload } = request.body() as {
      room?: string | null
      event?: string
      payload?: unknown
    }

    if (typeof event !== 'string' || !event.length) {
      return response.badRequest({ message: 'Invalid event' })
    }

    const ws = await import('#services/ws_service').then((m) => m.default)

    if (room != null && room !== '') {
      if (typeof room !== 'string') {
        return response.badRequest({ message: 'Invalid room' })
      }
      const target = await ws.to(room)
      target?.emit(event, payload)
    } else {
      // For global broadcast, also push to all known socket IDs in the database
      const sockets = await import('#models/user_socket').then((m) => m.default)
      const allActive = await sockets.query().select('socketId')
      const socketIds = allActive.map((s) => s.socketId)
      for (const sid of socketIds) {
        ws.io?.to(sid).emit(event, payload)
      }
    }

    return response.ok({ success: true })
  })
  .use([middleware.throttle({ limiter: 'internal' })])

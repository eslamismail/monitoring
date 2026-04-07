import router from '@adonisjs/core/services/router'
import env from '#start/env'
import { middleware } from '#start/kernel'

router.post('/api/internal/broadcast', async ({ request, response }) => {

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
    ws.io?.to(room).emit(event, payload)
  } else {
    ws.io?.emit(event, payload)
  }

  return response.ok({ success: true })
}).use([middleware.throttle({ limiter: 'internal' })])


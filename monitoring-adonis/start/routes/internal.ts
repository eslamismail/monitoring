import router from '@adonisjs/core/services/router'

router.post('/api/internal/broadcast', async ({ request, response }) => {
  const ip = request.ip()
  const allowed = ['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']
  if (!allowed.includes(ip)) {
    return response.unauthorized({ message: 'Unauthorized IPC' })
  }

  const { room, event, payload } = request.body()
  const ws = await import('#services/ws_service').then((m) => m.default)

  if (room) {
    ws.io?.to(room).emit(event, payload)
  } else {
    ws.io?.emit(event, payload)
  }

  return response.ok({ success: true })
})

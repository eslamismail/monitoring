import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const TicketsController = () => import('#controllers/tickets_controller')

router
  .group(() => {
    router.get('/tickets', [TicketsController, 'index'])
    router.get('/tickets/:id', [TicketsController, 'show'])
    router.post('/tickets', [TicketsController, 'store'])
    router.post('/tickets/:id/messages', [TicketsController, 'storeReply'])
    router.put('/tickets/:id/status', [TicketsController, 'updateStatus'])
    router.delete('/tickets/:id', [TicketsController, 'destroy'])
  })
  .use(middleware.auth())

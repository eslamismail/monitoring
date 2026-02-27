import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const AlertsController = () => import('#controllers/alerts_controller')

router
  .group(() => {
    router.get('/alerts', [AlertsController, 'index'])
    router.post('/alerts', [AlertsController, 'store'])
    router.get('/alerts/:id', [AlertsController, 'show'])
    router.put('/alerts/:id', [AlertsController, 'update'])
    router.delete('/alerts/:id', [AlertsController, 'destroy'])
    router.put('/alerts/:id/toggle', [AlertsController, 'toggle'])
  })
  .use(middleware.auth())

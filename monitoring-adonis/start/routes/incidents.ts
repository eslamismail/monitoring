import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const IncidentsController = () => import('#controllers/incidents_controller')

router
  .group(() => {
    router.get('/incidents', [IncidentsController, 'index'])
    router.get('/incidents/stats', [IncidentsController, 'stats'])
    router.get('/incidents/:id', [IncidentsController, 'show'])
    router.get('/incidents/:id/history', [IncidentsController, 'history'])
    router.get('/incidents/:id/forensic', [IncidentsController, 'forensic'])
    router.post('/incidents/:id/acknowledge', [IncidentsController, 'acknowledge'])
    router.post('/incidents/:id/resolve', [IncidentsController, 'resolve'])
  })
  .use(middleware.auth())

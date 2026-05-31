import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const WebserversController = () => import('#controllers/webservers_controller')

router
  .group(() => {
    router.get('/devices/:id/webservers', [WebserversController, 'metrics'])
    router.post('/devices/:id/webservers/:name/:action', [WebserversController, 'action'])
  })
  .use([middleware.auth()])

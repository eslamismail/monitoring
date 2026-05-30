import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const UsersController = () => import('#controllers/users_controller')

router
  .group(() => {
    router.get('/users', [UsersController, 'index'])
    router.post('/users', [UsersController, 'store'])
    router.get('/users/:id', [UsersController, 'show'])
    router.put('/users/:id', [UsersController, 'update'])
    router.delete('/users/:id', [UsersController, 'destroy'])
    
    router.put('/users/:id/subscription', [UsersController, 'updateSubscription'])
    router.delete('/users/:id/subscription', [UsersController, 'cancelSubscription'])
  })
  .use([middleware.auth(), middleware.admin()])

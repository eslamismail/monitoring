import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
const SubscriptionsController = () => import('#controllers/subscriptions_controller')

router.group(() => {
  // Public
  router.get('/subscription-plans', [SubscriptionsController, 'plans'])

  // User
  router.get('/subscription/current', [SubscriptionsController, 'current']).use(middleware.auth())
  router
    .post('/subscription/subscribe', [SubscriptionsController, 'subscribe'])
    .use(middleware.auth())

  // Admin Only
  router
    .group(() => {
      router.post('/subscription-plans', [SubscriptionsController, 'store'])
      router.put('/subscription-plans/:id', [SubscriptionsController, 'update'])
      router.delete('/subscription-plans/:id', [SubscriptionsController, 'destroy'])
    })
    .use([middleware.auth(), middleware.admin()])
})

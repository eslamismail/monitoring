import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const DashboardController = () => import('#controllers/dashboard_controller')

router
  .group(() => {
    router.get('/dashboard/stats', [DashboardController, 'index'])
    router.get('/dashboard/devices', [DashboardController, 'devices'])
    router.get('/dashboard/chart', [DashboardController, 'chart'])
  })
  .use([middleware.auth(), middleware.throttle({ limiter: 'api' })])


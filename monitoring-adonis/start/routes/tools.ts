import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const ToolsController = () => import('#controllers/tools_controller')

router
  .group(() => {
    router.get('/tools/ip-lookup', [ToolsController, 'ipLookup'])
  })
  .use([middleware.auth(), middleware.throttle({ limiter: 'api' })])

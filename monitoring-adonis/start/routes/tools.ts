import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const ToolsController = () => import('#controllers/tools_controller')

router
  .group(() => {
    router.get('/tools/ip-lookup', [ToolsController, 'ipLookup'])
    router.get('/tools/speedtest/ping', [ToolsController, 'speedtestPing'])
    router.get('/tools/speedtest/download', [ToolsController, 'speedtestDownload'])
    router.post('/tools/speedtest/upload', [ToolsController, 'speedtestUpload'])
  })
  .use([middleware.auth(), middleware.throttle({ limiter: 'api' })])

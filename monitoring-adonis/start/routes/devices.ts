import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const DevicesController = () => import('#controllers/devices_controller')
const AgentController = () => import('#controllers/agent_controller')

router
  .group(() => {
    router.get('/devices', [DevicesController, 'index'])
    router.get('/agent-download', [AgentController, 'download'])
    router.post('/devices', [DevicesController, 'store']).use(middleware.subscriptionLimit())
    router.get('/devices/ai-predictions', [DevicesController, 'getAiPredictions'])
    router.post('/devices/test-connection', [DevicesController, 'testConnection'])
    router.get('/devices/:id', [DevicesController, 'show'])
    router.put('/devices/:id', [DevicesController, 'update'])
    router.delete('/devices/:id', [DevicesController, 'destroy'])
    router.post('/devices/:id/toggle-status', [DevicesController, 'toggleStatus'])
    router.post('/devices/:id/poll', [DevicesController, 'poll'])
    router.post('/devices/:id/trigger-heavy-log', [DevicesController, 'triggerHeavyLog'])
    router.post('/devices/:id/speedtest', [DevicesController, 'runSpeedTest'])
    router.post('/devices/:id/train', [DevicesController, 'train'])
    router.get('/devices/:id/metrics', [DevicesController, 'metrics'])
    router.get('/devices/:id/processes', [DevicesController, 'processes'])
    router.get('/devices/:id/logs', [DevicesController, 'logs'])
    router.get('/devices/:id/metrics-history', [DevicesController, 'metricsHistory'])
    router.get('/devices/:id/prediction-history', [DevicesController, 'predictionHistory'])
    router.get('/devices/:id/active-users', [DevicesController, 'activeUsers'])
    router.post('/devices/:id/agent-update', [AgentController, 'update'])
    router.get('/devices/:id/test-agent', [AgentController, 'testAgent'])
  })
  .use([middleware.auth(), middleware.throttle({ limiter: 'api' })])

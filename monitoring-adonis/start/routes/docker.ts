import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const DockerController = () => import('#controllers/docker_controller')

// the endpoint structure is expected to be `/api/v1/devices/:id/docker/...`
router
  .group(() => {
    router.get('/devices/:id/docker/metrics', [DockerController, 'metrics'])
    router.post('/devices/:id/docker/verify', [DockerController, 'verify'])
    router.get('/devices/:id/docker/:containerId/logs', [DockerController, 'logs'])
    router.post('/devices/:id/docker/:containerId/:action', [DockerController, 'action'])
  })
  .use([middleware.auth()]) // Ensure that basic auth middleware is applied based on how other routes are setup.

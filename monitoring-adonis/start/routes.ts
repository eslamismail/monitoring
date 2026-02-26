/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const DeviceController = () => import('#controllers/device_controller')
const AuthController = () => import('#controllers/auth_controller')

router.post('/auth/register', [AuthController, 'register'])
router.post('/auth/login', [AuthController, 'login'])

router
  .group(() => {
    router.get('/auth/me', [AuthController, 'me'])
    router.put('/auth/profile', [AuthController, 'updateProfile'])
    router.post('/auth/logout', [AuthController, 'logout'])
  })
  .use(middleware.auth())

router.get('/', async () => {
  return {
    hello: 'world',
  }
})

router.post('/api/internal/broadcast', async ({ request, response }) => {
  const ip = request.ip()
  const allowed = ['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']
  if (!allowed.includes(ip)) {
    return response.unauthorized({ message: 'Unauthorized IPC' })
  }

  const { room, event, payload } = request.body()
  const ws = await import('#services/ws_service').then((m) => m.default)
  ws.io?.to(room).emit(event, payload)
  return response.ok({ success: true })
})

const DashboardController = () => import('#controllers/dashboard_controller')
const AlertController = () => import('#controllers/alert_controller')
const IncidentController = () => import('#controllers/incident_controller')
const DeviceGroupsController = () => import('#controllers/device_groups_controller')
const UsersController = () => import('#controllers/users_controller')
const SettingsController = () => import('#controllers/settings_controller')

router
  .group(() => {
    router.get('/dashboard/stats', [DashboardController, 'index'])
    router.get('/dashboard/devices', [DashboardController, 'devices'])
    router.get('/dashboard/chart', [DashboardController, 'chart'])

    router.get('/devices', [DeviceController, 'index'])
    router.post('/devices', [DeviceController, 'store'])
    router.get('/devices/groups', [DeviceController, 'groups'])
    router.post('/devices/test-connection', [DeviceController, 'testConnection'])
    router.get('/devices/:id', [DeviceController, 'show'])
    router.put('/devices/:id', [DeviceController, 'update'])
    router.delete('/devices/:id', [DeviceController, 'destroy'])
    router.post('/devices/:id/poll', [DeviceController, 'poll'])
    router.get('/devices/:id/metrics', [DeviceController, 'metrics'])
    router.get('/devices/:id/processes', [DeviceController, 'processes'])

    router.get('/device-groups', [DeviceGroupsController, 'index'])
    router.post('/device-groups', [DeviceGroupsController, 'store'])
    router.get('/device-groups/:id', [DeviceGroupsController, 'show'])
    router.put('/device-groups/:id', [DeviceGroupsController, 'update'])
    router.delete('/device-groups/:id', [DeviceGroupsController, 'destroy'])

    router.get('/users', [UsersController, 'index'])
    router.get('/users/:id', [UsersController, 'show'])
    router.delete('/users/:id', [UsersController, 'destroy'])

    router.get('/alerts', [AlertController, 'index'])
    router.post('/alerts', [AlertController, 'store'])
    router.get('/alerts/:id', [AlertController, 'show'])
    router.put('/alerts/:id', [AlertController, 'update'])
    router.delete('/alerts/:id', [AlertController, 'destroy'])
    router.put('/alerts/:id/toggle', [AlertController, 'toggle'])

    router.get('/incidents', [IncidentController, 'index'])
    router.get('/incidents/stats', [IncidentController, 'stats'])
    router.get('/incidents/:id', [IncidentController, 'show'])
    router.get('/incidents/:id/history', [IncidentController, 'history'])
    router.post('/incidents/:id/acknowledge', [IncidentController, 'acknowledge'])
    router.post('/incidents/:id/resolve', [IncidentController, 'resolve'])

    router.get('/settings', [SettingsController, 'index'])
    router.put('/settings', [SettingsController, 'update'])
    router.post('/settings/test-smtp', [SettingsController, 'testSmtp'])
  })
  .use(middleware.auth())

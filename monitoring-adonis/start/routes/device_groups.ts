import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const DeviceGroupsController = () => import('#controllers/device_groups_controller')

router
  .group(() => {
    router.get('/device-groups', [DeviceGroupsController, 'index'])
    router.post('/device-groups', [DeviceGroupsController, 'store'])
    router.get('/device-groups/:id', [DeviceGroupsController, 'show'])
    router.put('/device-groups/:id', [DeviceGroupsController, 'update'])
    router.delete('/device-groups/:id', [DeviceGroupsController, 'destroy'])
  })
  .use(middleware.auth())

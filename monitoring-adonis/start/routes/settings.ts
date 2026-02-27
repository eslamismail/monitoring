import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const SettingsController = () => import('#controllers/settings_controller')

router
  .group(() => {
    router.get('/settings', [SettingsController, 'index'])
    router.put('/settings', [SettingsController, 'update'])
    router.post('/settings/test-smtp', [SettingsController, 'testSmtp'])
  })
  .use(middleware.auth())

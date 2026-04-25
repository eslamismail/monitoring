import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const SettingsController = () => import('#controllers/settings_controller')

// Public settings (theme, app name)
router.get('/settings/public', [SettingsController, 'public'])

router
  .group(() => {
    router.get('/settings', [SettingsController, 'index'])
    router.put('/settings', [SettingsController, 'update'])
    router.post('/settings/test-smtp', [SettingsController, 'testSmtp'])
  })
  .use(middleware.auth())

router
  .group(() => {
    // Logs
    router.get('/logs', [() => import('#controllers/logs_controller'), 'index'])
    router.delete('/logs', [() => import('#controllers/logs_controller'), 'destroy'])
  })
  .use(middleware.auth())

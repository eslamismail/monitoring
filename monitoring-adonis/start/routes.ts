/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import { middleware } from './kernel.js'

// Import controllers for routes defined directly here

router.get('/', async () => {
  return {
    name: 'SNMP Monitoring API',
    version: '1.0.0',
    status: 'online',
  }
})

router
  .group(() => {
    // Logs
    router.get('/logs', [() => import('#controllers/logs_controller'), 'index'])
    router.delete('/logs', [() => import('#controllers/logs_controller'), 'destroy'])
  })
  .use(middleware.auth())

/**
 * Import modular route files
 */
import './routes/auth.js'
import './routes/dashboard.js'
import './routes/devices.js'
import './routes/device_groups.js'
import './routes/alerts.js'
import './routes/incidents.js'
import './routes/settings.js'
import './routes/users.js'
import './routes/internal.js'

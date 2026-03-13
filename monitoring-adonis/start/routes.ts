/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import SnmpService from '#services/snmp_service'

router.get('test', async () => {
  const device = await db.from('devices').select('*').whereIn('connection_type', ['snmp']).first()

  return new SnmpService().getProcesses(device)
})
router.get('/', async () => {
  return {
    name: 'SNMP Monitoring API',
    version: '1.0.0',
    status: 'online',
  }
})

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

/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import Device from '#models/device'
import AgentService from '#services/agent_service'

router.get('/test', async () => {
  const device = await Device.query().where('id', 28).first()
  const sysLogs = await new AgentService().getNetworkConnections(device!)
  return sysLogs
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

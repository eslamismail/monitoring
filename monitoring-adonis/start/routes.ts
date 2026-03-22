/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import Device from '#models/device'
import ProtocolResolver from '#services/protocol_resolver'

router.get('/test', async () => {
  const device = await Device.query().where('id', 28).first()
  if (!device) {
    return { error: 'Device not found' }
  }

  const resolver = await app.container.make(ProtocolResolver)
  const info = await resolver.resolve(device).getSystemInfo(device)
  return info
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

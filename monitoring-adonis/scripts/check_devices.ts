import db from '@adonisjs/lucid/services/db'

async function checkDevices() {
  const devices = await db
    .from('devices')
    .select(
      'id',
      'name',
      'ip_address',
      'agent_port',
      'agent_token',
      'connection_type',
      'db_monitor',
      'db_type'
    )
  console.log(JSON.stringify(devices, null, 2))
  process.exit(0)
}

checkDevices()

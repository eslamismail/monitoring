
import db from '@adonisjs/lucid/services/db'
import DeviceSpec from '#models/device_spec'

async function checkSpecs() {
  const specs = await DeviceSpec.all()
  console.log(JSON.stringify(specs.map(s => s.serialize()), null, 2))
  process.exit(0)
}

checkSpecs()

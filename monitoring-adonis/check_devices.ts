import Device from '#models/device'

async function check() {
  const devices = await Device.query().where('has_docker', true)
  console.log(`Found ${devices.length} devices with Docker enabled.`)
  devices.forEach((d) => {
    console.log(
      `- Device: ${d.name} (ID: ${d.id}, IP: ${d.ip_address}, Connection: ${d.connection_type})`
    )
  })

  if (devices.length === 0) {
    const all = await Device.query().limit(5)
    console.log('\nTop 5 devices in database:')
    all.forEach((d) => {
      console.log(`- Device: ${d.name} (ID: ${d.id}, has_docker: ${d.has_docker})`)
    })
  }
}

check()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

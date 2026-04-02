const Device = require('./build/app/models/device.js').default
async function check() {
  const devices = await Device.all()
  console.log(JSON.stringify(devices, null, 2))
}
check()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

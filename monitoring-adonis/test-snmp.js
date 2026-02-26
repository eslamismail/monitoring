const snmp = require('net-snmp')

const ip = '192.168.131.140'
const sysDescrOid = '1.3.6.1.2.1.1.1.0'

const options = {
  port: 161,
  retries: 1,
  timeout: 4000,
  transport: 'udp4',
  version: snmp.Version3,
  idBitsSize: 32,
}

const user = {
  name: 'monitorUser',
  level: snmp.SecurityLevel.authPriv,
  authProtocol: snmp.AuthProtocols.sha,
  authKey: 'YourAuthPassword123',
  privProtocol: snmp.PrivProtocols.aes,
  privKey: 'YourAuthPassword123',
}

console.log('Testing SNMPv3 with authPriv...')
const session = snmp.createV3Session(ip, user, options)

session.get([sysDescrOid], (error, varbinds) => {
  if (error) {
    console.error('SNMP test failed:', error.message)
    console.log('\nTIMEOUT ERROR DETECTED. The VM is rejecting or dropping SNMPv3 packets.')
  } else {
    for (let i = 0; i < varbinds.length; i++) {
      if (snmp.isVarbindError(varbinds[i])) {
        console.error(snmp.varbindError(varbinds[i]))
      } else {
        console.log('SUCCESS! SysDescr = ' + varbinds[i].value.toString())
      }
    }
  }
  session.close()
})

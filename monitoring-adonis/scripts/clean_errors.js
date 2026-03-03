import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.join(__dirname, '../app')
const commandsDir = path.join(__dirname, '../commands')

function fixFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8')
  let modified = false

  // Fix module.ModelName -> module.default
  if (content.includes('alertModule.Alert')) {
    content = content.replace('alertModule.Alert', 'alertModule.default')
    modified = true
  }
  if (content.includes('metricModule.Metric')) {
    content = content.replace('metricModule.Metric', 'metricModule.default')
    modified = true
  }
  if (content.includes('deviceModule.Device')) {
    content = content.replace('deviceModule.Device', 'deviceModule.default')
    modified = true
  }
  if (content.includes('module.Device')) {
    content = content.replace('module.Device', 'module.default')
    modified = true
  }

  // Fix implicit any
  if (content.includes('const devices = await DeviceModel.query().where((query) => {')) {
    content = content.replace(
      'const devices = await DeviceModel.query().where((query) => {',
      'const devices = await DeviceModel.query().where((query: any) => {'
    )
    modified = true
  }

  // Fix argument of type unknown
  if (content.includes('await this.collectForDevice(device, false)')) {
    content = content.replace(
      'await this.collectForDevice(device, false)',
      'await this.collectForDevice(device as any, false)'
    )
    modified = true
  }

  // Remove unused imports
  const unusedModels = [
    { file: 'app/services/alerts_service.ts', model: 'Alert' },
    { file: 'app/services/dashboard_service.ts', model: 'Device' },
    { file: 'app/services/dashboard_service.ts', model: 'Metric' },
    { file: 'app/services/dashboard_service.ts', model: 'Incident' },
    { file: 'app/services/device_groups_service.ts', model: 'DeviceGroup' },
    { file: 'app/services/devices_service.ts', model: 'Metric' },
    { file: 'app/services/devices_service.ts', model: 'Incident' },
    { file: 'app/services/devices_service.ts', model: 'DeviceGroup' },
    { file: 'app/services/incidents_service.ts', model: 'Incident' },
    { file: 'app/services/metric_collector_service.ts', model: 'Metric' },
    { file: 'app/services/settings_service.ts', model: 'Setting' },
    { file: 'app/services/users_service.ts', model: 'User' },
  ]

  for (const { file, model } of unusedModels) {
    if (filePath.replace(/\\/g, '/').endsWith(file)) {
      const regex = new RegExp(`import ${model} from '#models/[a-z_]+'\\r?\\n`)
      if (content.match(regex)) {
        content = content.replace(regex, '')
        modified = true
      }
    }
  }

  // Fix debug circular command unused variable
  if (filePath.replace(/\\/g, '/').endsWith('commands/debug_circular.ts')) {
    if (content.includes('const q = DeviceModel.query()')) {
      content = content.replace('const q = DeviceModel.query()', 'DeviceModel.query()')
      modified = true
    }
    if (content.includes('const { default: Service } = await import')) {
      content = content.replace('const { default: Service } = await import', 'await import')
      modified = true
    }
  }

  if (modified) {
    fs.writeFileSync(filePath, content)
    console.log(`Fixed TS errors in ${filePath}`)
  }
}

function processDirectory(dir) {
  if (!fs.existsSync(dir)) return
  const files = fs.readdirSync(dir)
  for (const file of files) {
    const fullPath = path.join(dir, file)
    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath)
    } else if (fullPath.endsWith('.ts')) {
      fixFile(fullPath)
    }
  }
}

processDirectory(appDir)
processDirectory(commandsDir)
console.log('Done fixing final TS errors.')

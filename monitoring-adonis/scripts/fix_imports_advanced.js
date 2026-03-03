import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.join(__dirname, '../app')
const commandsDir = path.join(__dirname, '../commands')

function fixFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8')
  let modified = false

  // Fix: import STANDARD_OIDS from '#models/metric' -> import { STANDARD_OIDS } from '#models/metric'
  if (content.match(/import STANDARD_OIDS from '#models\/metric'/)) {
    content = content.replace(
      /import STANDARD_OIDS from '#models\/metric'/,
      "import { STANDARD_OIDS } from '#models/metric'"
    )
    modified = true
  }

  // Also check if we have `import Metric from '#models/metric'` missing STANDARD_OIDS
  // We'll leave it simple for now

  // Fix: const { Model } = await import('#models/model')
  // Match: const { Device } = await import('#models/device')
  // Match: const { Device: DeviceModel } = await import('#models/device')
  const importRegex =
    /(?:const|let)\s+\{\s*([A-Za-z0-9_]+)(?:\s*:\s*([A-Za-z0-9_]+))?\s*\}\s*=\s*(?:await\s+)?import\((['`"]#models\/[a-z_]+['`"])\)/g

  content = content.replace(importRegex, (match, p1, p2, p3) => {
    modified = true
    const targetName = p2 ? p2 : p1
    return `const { default: ${targetName} } = await import(${p3})`
  })

  // Fix missing STANDARD_OIDS if it was removed
  // Not strictly needed if my regex fixes it.

  if (modified) {
    fs.writeFileSync(filePath, content)
    console.log(`Fixed imports in ${filePath}`)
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
console.log('Done fixing complex imports.')

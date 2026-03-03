import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const modelsDir = path.join(__dirname, '../app/models')

function processDirectory(dir) {
  if (!fs.existsSync(dir)) return
  const files = fs.readdirSync(dir)
  for (const file of files) {
    const fullPath = path.join(dir, file)
    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath)
    } else if (fullPath.endsWith('.ts')) {
      let content = fs.readFileSync(fullPath, 'utf8')
      let modified = false

      const regex =
        /^import type ([A-Z][a-zA-Z0-9_]+) from ['`"]#models\/([A-Z][a-zA-Z0-9_]+)['`"]/gm
      if (content.match(regex)) {
        content = content.replace(regex, (match, p1, p2) => {
          let lowerName = p2
            .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
            .replace(/^_/, '')
          return `import type ${p1} from '#models/${lowerName}'`
        })
        modified = true
      }

      if (modified) {
        fs.writeFileSync(fullPath, content)
        console.log(`Fixed casing in ${fullPath}`)
      }
    }
  }
}

processDirectory(modelsDir)
console.log('Finished converting static model imports to lowercase.')

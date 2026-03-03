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

      // 1. Change `import type Model from '#models/...'` to `import Model from '#models/...'`
      const importRegex =
        /import\s+type\s+([A-Za-z0-9_]+)\s+from\s+['"`]#models\/([a-z0-9_]+)['"`]/g
      if (content.match(importRegex)) {
        content = content.replace(importRegex, "import $1 from '#models/$2'")
        modified = true
      }

      // 2. Change `@belongsTo(() => import('#models/...').then((m) => m.default))` to `@belongsTo(() => Model)`
      const relationRegex =
        /(@belongsTo|@hasOne|@hasMany)\(\(\)\s*=>\s*import\(['"`]#models\/([a-z0-9_]+)['"`]\)(?:\.then\s*\([^)]*\)\s*=>\s*[^)]+\))?\)/g
      // Wait, simpler: just match anything up to the closing `)` of the decorator, but inside we know it starts with `() => import`
      // Actually, let's just use `indexOf` or a simpler regex.
      const simplerRegex =
        /(@belongsTo|@hasOne|@hasMany)\(\(\)\s*=>\s*import\(['"`]#models\/([a-z0-9_]+)['"`]\)(?:\.then\s*\(\s*\(\s*m\s*\)\s*=>\s*m\.default\s*\))?\)/g

      if (content.match(simplerRegex)) {
        content = content.replace(simplerRegex, (match, decorator, modelFile) => {
          modified = true
          const modelName = modelFile
            .split('_')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join('')
          return `${decorator}(() => ${modelName})`
        })
      }

      if (modified) {
        fs.writeFileSync(fullPath, content)
        console.log(`Fixed relations safely in ${fullPath}`)
      }
    }
  }
}

processDirectory(modelsDir)
console.log('Finished applying standard circular-safe relations.')

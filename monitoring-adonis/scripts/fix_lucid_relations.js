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

      // Match @belongsTo(() => import('#models/user')) or @hasMany(() => import('#models/metric'))
      const regex = /\(\(\)\s*=>\s*import\(['`"]#models\/([a-z_]+)['`"]\)\)/g
      if (content.match(regex)) {
        content = content.replace(regex, "(() => import('#models/$1').then((m) => m.default))")
        modified = true
      }

      // If it already has .then((m) => m.default) it won't match the regex exactly because of the trailing `))`
      // Actually my regex `\(\(\)\s*=>\s*import\(['`"]#models\/([a-z_]+)['`"]\)\)` will only match if there's no `.then` inside the inner parenthesis. Wait!
      // `() => import('#models/user')` -> the regex matches the whole thing.
      // Let's test `() => import('#models/user')` -> yes.
      // What if it is `() => import('#models/user').then((m) => m.default)`?
      // The regex `import\(...\)\)` will not match because the `))` is separated by `.then(...)`.
      // So this is safe.

      if (modified) {
        fs.writeFileSync(fullPath, content)
        console.log(`Fixed relations in ${fullPath}`)
      }
    }
  }
}

processDirectory(modelsDir)
console.log('Finished applying .then((m) => m.default) to Lucid relations.')

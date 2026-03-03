import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const modelsDir = path.join(__dirname, '../app/models')

function cleanModelFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8')

  // Remove the complex multi-line .then(...) blocks for belongsTo
  content = content.replace(
    /@belongsTo\(\(\) =>[\s\S]*?import\((['`][^'`]+['`])\)[\s\S]*?\n\s*\)/g,
    '@belongsTo(() => import($1))'
  )

  // Remove the complex multi-line .then(...) blocks for hasMany
  content = content.replace(
    /@hasMany\(\(\) =>[\s\S]*?import\((['`][^'`]+['`])\)[\s\S]*?\n\s*\)/g,
    '@hasMany(() => import($1))'
  )

  fs.writeFileSync(filePath, content)
  console.log(`Cleaned ${filePath}`)
}

function processDirectory(dir) {
  const files = fs.readdirSync(dir)
  for (const file of files) {
    const fullPath = path.join(dir, file)
    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath)
    } else if (fullPath.endsWith('.ts')) {
      cleanModelFile(fullPath)
    }
  }
}

processDirectory(modelsDir)
console.log('Done cleaning models')

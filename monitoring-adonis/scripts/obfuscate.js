import { readFileSync, writeFileSync, renameSync, existsSync, rmSync } from 'node:fs'
import { glob } from 'glob'
import JavaScriptObfuscator from 'javascript-obfuscator'
import { join, dirname, basename, extname, relative, resolve } from 'node:path'

const BUILD_DIR = resolve('build').replace(/\\/g, '/')
const PACKAGE_JSON = join(BUILD_DIR, 'package.json')

async function run() {
  console.log('🚀 Starting obfuscation and filename mangling...')

  // 0. Delete source map files (.js.map)
  console.log('🧹 Cleaning up source maps...')
  const maps = await glob('build/**/*.js.map')
  for (const map of maps) {
    rmSync(map)
  }

  // 1. Get all JS files in build
  const allFiles = (
    await glob('build/**/*.js', {
      ignore: [
        'build/bin/server.js',
        'build/ace.js',
        'build/adonisrc.js',
        'build/config/**/*.js',
        'build/database/**/*.js',
        'build/node_modules/**',
      ],
    })
  ).map((f) => resolve(f).replace(/\\/g, '/'))

  const mapping = {} // oldAbsolutePath -> newAbsolutePath
  const relativeMapping = {} // oldRelativePathFromBuild -> newRelativePathFromBuild

  // 2. Generate unique random names
  for (const file of allFiles) {
    const dir = dirname(file)
    const ext = extname(file)
    const randomName = 'v_' + Math.random().toString(36).substring(2, 12) + ext
    const newPath = join(dir, randomName).replace(/\\/g, '/')
    mapping[file] = newPath

    const oldRel = file.replace(BUILD_DIR + '/', '')
    const newRel = newPath.replace(BUILD_DIR + '/', '')
    relativeMapping[oldRel] = newRel
  }

  // 3. Update package.json imports
  if (existsSync(PACKAGE_JSON)) {
    console.log('📦 Updating package.json imports mapping...')
    const pkgText = readFileSync(PACKAGE_JSON, 'utf8')
    const pkg = JSON.parse(pkgText)

    const renamedCategories = [
      'controllers',
      'exceptions',
      'models',
      'services',
      'middleware',
      'validators',
      'helpers',
      'providers',
      'start',
    ]
    const newImports = {}

    if (pkg.imports) {
      for (const [alias, target] of Object.entries(pkg.imports)) {
        if (!renamedCategories.some((cat) => alias.startsWith(`#${cat}`))) {
          newImports[alias] = target
        }
      }
    }

    for (const category of renamedCategories) {
      const targetPrefix =
        category === 'providers' || category === 'start' ? `./${category}/` : `./app/${category}/`

      const normalizedTargetDir = join(BUILD_DIR, targetPrefix).replace(/\\/g, '/')
      const matchedFiles = allFiles.filter((f) => f.startsWith(normalizedTargetDir))

      for (const file of matchedFiles) {
        const relativeFile = file.replace(normalizedTargetDir, '')
        const aliasName = relativeFile.replace('.js', '')
        const fullAlias = `#${category}/${aliasName}`
        const mappedPath = './' + mapping[file].replace(BUILD_DIR + '/', '')
        newImports[fullAlias] = mappedPath
      }
    }

    pkg.imports = newImports
    pkg.pnpm = {
      onlyBuiltDependencies: [
        '@swc/core',
        '@swc/core-linux-x64-gnu',
        '@swc/core-linux-x64-musl',
        '@swc/core-win32-x64-msvc',
      ],
    }
    writeFileSync(PACKAGE_JSON, JSON.stringify(pkg, null, 2))
  }

  // 4. Process each file
  const filesToObfuscate = (await glob('build/**/*.js', { ignore: ['build/node_modules/**'] })).map(
    (f) => resolve(f).replace(/\\/g, '/')
  )

  for (const file of filesToObfuscate) {
    if (!existsSync(file)) continue
    let content = readFileSync(file, 'utf8')
    const currentFileAbsDir = dirname(file)

    // Update relative path references accurately
    content = content.replace(/['"](\.?\.\/[^'"]+\.js)['"]/g, (match, relPath) => {
      const absoluteTarget = resolve(currentFileAbsDir, relPath).replace(/\\/g, '/')
      const targetRelFromBuild = absoluteTarget.replace(BUILD_DIR + '/', '')

      if (relativeMapping[targetRelFromBuild]) {
        const newTargetRelFromBuild = relativeMapping[targetRelFromBuild]
        const newAbsoluteTarget = join(BUILD_DIR, newTargetRelFromBuild)

        // Calculate new relative path from current file to new target
        let newRel = relative(currentFileAbsDir, newAbsoluteTarget).replace(/\\/g, '/')
        if (!newRel.startsWith('.')) newRel = './' + newRel
        return match.replace(relPath, newRel)
      }
      return match
    })

    console.log(`🔒 Obfuscating: ${file}`)
    const obfuscationResult = JavaScriptObfuscator.obfuscate(content, {
      compact: true,
      controlFlowFlattening: false, // Disabled for stability
      deadCodeInjection: false, // Disabled to prevent breaking logic
      debugProtection: false,
      disableConsoleOutput: false,
      identifierNamesGenerator: 'hexadecimal',
      log: false,
      numbersToExpressions: true,
      renameGlobals: false,
      selfDefending: false, // Disabled for stability
      simplify: true,
      splitStrings: true,
      stringArray: true,
      stringArrayEncoding: ['base64'],
      stringArrayThreshold: 0.75,
      transformObjectKeys: false, // Disabled to prevent metadata breakage
      unicodeEscapeSequence: false,
    })

    writeFileSync(file, obfuscationResult.getObfuscatedCode())
  }

  // 5. Physically rename the files
  console.log('📂 Renaming files on disk...')
  // Sort mappings by path length to avoid issues with directory/file naming conflicts
  const sortedMappings = Object.entries(mapping).sort((a, b) => b[0].length - a[0].length)
  for (const [oldPath, newPath] of sortedMappings) {
    if (existsSync(oldPath)) {
      renameSync(oldPath, newPath)
    }
  }

  console.log('✅ Obfuscation and mangling completed successfully!')
}

run().catch((err) => {
  console.error('❌ Error during obfuscation:', err)
  process.exit(1)
})

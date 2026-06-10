/**
 * Dev launcher script that sets NODE_OPTIONS for Node 20 compatibility
 * before delegating to `node ace serve --watch`.
 *
 * @adonisjs/assembler v8+ uses @poppinss/ts-exec which requires
 * Node >= 22 (module-typescript format). On Node 20 we fall back to
 * ts-node-maintained which provides equivalent .ts loading via the
 * classic ESM loader hooks.
 */
import { execSync } from 'node:child_process'

const nodeVersion = Number(process.versions.node.split('.')[0])

if (nodeVersion < 22) {
  process.env.NODE_OPTIONS = [
    process.env.NODE_OPTIONS || '',
    '--import=ts-node-maintained/register/esm',
  ]
    .filter(Boolean)
    .join(' ')
}

try {
  execSync('node ace serve --watch', {
    stdio: 'inherit',
    cwd: process.cwd(),
    env: process.env,
  })
} catch {
  process.exit(1)
}

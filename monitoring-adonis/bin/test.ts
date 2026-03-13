import 'reflect-metadata'
import { Ignitor, prettyPrintError } from '@adonisjs/core'
import { configure, processCLIArgs, run } from '@japa/runner'

/**
 * URL to the application root. AdonisJS need it to resolve
 * paths to file and directories for scaffolding commands
 */
const APP_ROOT = new URL('../', import.meta.url)

/**
 * The importer is used to import files in context of the
 * application.
 */
const IMPORTER = (filePath: string | URL) => {
  if (typeof filePath === 'string') {
    if (filePath.startsWith('./') || filePath.startsWith('../')) {
      return import(new URL(filePath, APP_ROOT).href)
    }
    return import(filePath)
  }
  return import(filePath.href)
}

new Ignitor(APP_ROOT, { importer: IMPORTER })
  .tap((app) => {
    app.booting(async () => {
      await import('#start/env')
    })
  })
  .testRunner()
  .configure(async (app) => {
    const { suites, ...config } = app.rcFile.tests
    const { assert } = await import('@japa/assert')
    const { pluginAdonisJS } = await import('@japa/plugin-adonisjs')

    processCLIArgs(process.argv.slice(2))

    return configure({
      ...config,
      suites,
      setup: [],
      teardown: [],
      plugins: [assert(), pluginAdonisJS(app)],
      importer: IMPORTER,
    })
  })
  .run(() => run())
  .catch((error) => {
    process.exitCode = 1
    prettyPrintError(error)
  })



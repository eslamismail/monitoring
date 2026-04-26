import env from '#start/env'
import app from '@adonisjs/core/services/app'
import { defineConfig, targets } from '@adonisjs/core/logger'

const loggerConfig = defineConfig({
  default: 'app',

  /**
   * The loggers object can be used to define multiple loggers.
   * By default, we configure only one logger (named "app").
   */
  loggers: {
    app: {
      enabled: true,
      name: env.get('APP_NAME'),
      level: env.get('LOG_LEVEL'),
      transport: {
        targets: targets()
          .pushIf(
            !app.inProduction,
            targets.pretty({
              ignore: 'pid,hostname',
              translateTime: 'HH:MM:ss',
              colorize: true,
            })
          )
          .push({
            target: 'pino-roll',
            options: {
              file: `${env.get('STORAGE_PATH', app.tmpPath())}/logs/system/app`,
              frequency: 'daily',
              dateFormat: 'yyyy-MM-dd',
              mkdir: true,
              extension: '.log',
            },
            level: env.get('LOG_LEVEL'),
          })
          .toArray(),
      },
    },
  },
})

export default loggerConfig

/**
 * Inferring types for the list of loggers you have configured
 * in your application.
 */
declare module '@adonisjs/core/types' {
  export interface LoggersList extends InferLoggers<typeof loggerConfig> {}
}

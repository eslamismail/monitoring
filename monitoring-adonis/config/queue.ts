import { defineConfig } from '@rlanz/bull-queue'
import env from '#start/env'

export default defineConfig({
  defaultConnection: {
    host: env.get('REDIS_HOST', '127.0.0.1'),
    port: env.get('REDIS_PORT', 6379),
  },
  queue: {},
  worker: {},
  jobs: {},
})

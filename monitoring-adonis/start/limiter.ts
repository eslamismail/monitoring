/*
|--------------------------------------------------------------------------
| Define HTTP limiters
|--------------------------------------------------------------------------
|
| The "limiter.define" method creates an HTTP middleware to apply rate
| limits on a route or a group of routes. Feel free to define as many
| throttle middleware as needed.
|
*/

import limiter from '@adonisjs/limiter/services/main'

export const global = limiter.define('global', () => {
  return limiter.allowRequests(100).every('1 minute')
})

export const auth = limiter.define('auth', () => {
  return limiter.allowRequests(5).every('1 minute').blockFor('30 minutes')
})

export const api = limiter.define('api', () => {
  return limiter.allowRequests(60).every('1 minute')
})

export const internal = limiter.define('internal', () => {
  return limiter.allowRequests(120).every('1 minute')
})

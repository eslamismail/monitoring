import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const AuthController = () => import('#controllers/auth_controller')

router
  .post('/auth/register', [AuthController, 'register'])
  .use([middleware.throttle({ limiter: 'auth' })])
router
  .post('/auth/login', [AuthController, 'login'])
  .use([middleware.throttle({ limiter: 'auth' })])

const SocialAuthController = () => import('#controllers/social_auth_controller')
router.get('/auth/google/redirect', [SocialAuthController, 'redirect'])
router.get('/auth/google/callback', [SocialAuthController, 'callback'])

router
  .group(() => {
    router.get('/auth/me', [AuthController, 'me'])
    router.put('/auth/profile', [AuthController, 'updateProfile'])
    router.post('/auth/logout', [AuthController, 'logout'])
  })
  .use([middleware.auth()])

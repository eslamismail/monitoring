import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const AuthController = () => import('#controllers/auth_controller')

router.post('/auth/register', [AuthController, 'register'])
router.post('/auth/login', [AuthController, 'login'])

router
  .group(() => {
    router.get('/auth/me', [AuthController, 'me'])
    router.put('/auth/profile', [AuthController, 'updateProfile'])
    router.post('/auth/logout', [AuthController, 'logout'])
  })
  .use([middleware.auth()])

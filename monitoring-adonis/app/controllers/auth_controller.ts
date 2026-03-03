import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AuthService from '#services/auth_service'
import User from '#models/user'
import { registerValidator, loginValidator, updateProfileValidator } from '#validators/auth'

@inject()
export default class AuthController {
  constructor(private authService: AuthService) {}

  async register({ request }: HttpContext) {
    const data = await request.validateUsing(registerValidator)
    const user = (await this.authService.register(data)) as User
    const token = await User.accessTokens.create(user)
    return {
      token: token.value!.release(),
      user: user,
    }
  }

  async login({ request }: HttpContext) {
    const { email, password } = await request.validateUsing(loginValidator)
    const user = (await this.authService.login(email, password)) as User
    const token = await User.accessTokens.create(user)
    return {
      token: token.value!.release(),
      user: user,
    }
  }

  async me({ auth }: HttpContext) {
    return auth.getUserOrFail()
  }

  async updateProfile({ request, auth }: HttpContext) {
    const user = auth.getUserOrFail() as unknown as User
    const data = await request.validateUsing(updateProfileValidator, { meta: { userId: user.id } })
    return this.authService.updateProfile(user, data)
  }

  async logout({ auth }: HttpContext) {
    const user = auth.getUserOrFail() as unknown as User
    const token = auth.user!.currentAccessToken
    if (token) {
      await User.accessTokens.delete(user, token.identifier)
    }
    return { success: true }
  }
}

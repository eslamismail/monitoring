import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import AuthService from '#services/auth_service'
import BaseController from '#controllers/base_controller'

@inject()
export default class SocialAuthController extends BaseController {
  constructor(private authService: AuthService) {
    super()
  }

  /**
   * Redirect to the Google OAuth page
   */
  async redirect({ ally }: HttpContext) {
    return ally.use('google').redirect()
  }

  /**
   * Handle the response from Google
   */
  async callback(ctx: HttpContext) {
    const { ally, response } = ctx
    const google = ally.use('google')

    /**
     * User has denied access
     */
    if (google.accessDenied()) {
      return response.redirect().toPath('/login?error=access_denied')
    }

    /**
     * OAuth state mismatch (possible CSRF)
     */
    if (google.stateMisMatch()) {
      return response.redirect().toPath('/login?error=state_mismatch')
    }

    /**
     * Google returned an error
     */
    if (google.hasError()) {
      return response.redirect().toPath('/login?error=google_error')
    }

    /**
     * Fetch user details
     */
    const googleUser = await google.user()

    /**
     * Find or create the user in our database
     */
    const user = await this.authService.findOrCreateSocialUser(googleUser)

    /**
     * Create access token
     */
    const session = await this.authService.createSession(user)

    /**
     * Redirect back to frontend with the token
     * In a production environment, you might want a more secure way to pass the token,
     * but for this dev setup, query params or a temporary receipt is common.
     */
    return response.redirect().toPath(`http://localhost:5173/auth/google/callback?token=${session.token}`)
  }
}

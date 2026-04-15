import User from '#models/user'

export default class AuthService {
  async register(data: any) {
    const user = await User.create(data)
    return user
  }

  async login(email: string, password: string) {
    const user = await User.verifyCredentials(email, password)
    return user
  }

  async createSession(user: User) {
    await user.load('userRoles')
    const token = await User.accessTokens.create(user)
    return { token: token.value!.release(), user }
  }

  async updateProfile(user: User, data: any) {
    if (data.password) {
      user.password = data.password
    }
    if (data.name) user.name = data.name
    if (data.email) user.email = data.email
    if (data.ui_settings) user.ui_settings = { ...(user.ui_settings || {}), ...data.ui_settings }

    await user.save()
    return user
  }
}

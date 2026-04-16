import User from '#models/user'

export default class AuthService {
  async register(data: any) {
    const user = await User.create(data)
    await user.syncRoles(['user'])
    return user
  }

  async login(email: string, password: string) {
    const user = await User.verifyCredentials(email, password)
    return user
  }

  async findOrCreateSocialUser(googleUser: any) {
    let user = await User.query()
      .where('email', googleUser.email)
      .orWhere('googleId', googleUser.id)
      .first()

    if (!user) {
      user = await User.create({
        name: googleUser.name,
        email: googleUser.email,
        googleId: googleUser.id,
        avatarUrl: googleUser.avatarUrl,
        // Since it's social login, password won't be used, but database requires it
        // We'll set a random high-entropy strings
        password: Math.random().toString(36).slice(-10) + Math.random().toString(36).slice(-10),
      })
      await user.syncRoles(['user'])
    } else {
      // Update google info if found by email but not linked yet
      user.googleId = googleUser.id
      user.avatarUrl = googleUser.avatarUrl
      await user.save()
    }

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

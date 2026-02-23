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

  async updateProfile(user: User, data: any) {
    if (data.password) {
      user.password = data.password
    }
    if (data.name) user.name = data.name
    if (data.email) user.email = data.email

    await user.save()
    return user
  }
}

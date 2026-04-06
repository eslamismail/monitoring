import { BaseSeeder } from '@adonisjs/lucid/seeders'
import Role from '#models/role'
import User from '#models/user'
import hash from '@adonisjs/core/services/hash'

export default class extends BaseSeeder {
  async run() {
    // 1. Create Roles
    await Role.updateOrCreate(
      { slug: 'admin' },
      {
        slug: 'admin',
        title: 'Administrator',
        scope: 'default',
        allowed: true,
      }
    )

    await Role.updateOrCreate(
      { slug: 'user' },
      {
        slug: 'user',
        title: 'User',
        scope: 'default',
        allowed: true,
      }
    )

    // 2. Create Admin User
    const adminUser = await User.updateOrCreate(
      { email: 'admin@admin.com' },
      {
        name: 'Admin',
        email: 'admin@admin.com',
        password: await hash.make('password'),
      }
    )

    // 3. Assign Admin Role
    await adminUser.syncRoles(['admin'])
  }
}

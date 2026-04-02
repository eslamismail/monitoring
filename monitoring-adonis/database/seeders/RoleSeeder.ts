import { BaseSeeder } from '@adonisjs/lucid/seeders'
import Role from '#models/role'

export default class extends BaseSeeder {
  async run() {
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
  }
}

import { ApplicationService } from '@adonisjs/core/types'
import { morphMap } from '@holoyan/morph-map-js'

export default class AclProvider {
  constructor(protected app: ApplicationService) {}

  public async boot() {
    /**
     * Register User model in morph map
     */
    const { default: User } = await import('../app/models/user.js')
    // @ts-ignore
    morphMap.set('users', User)
  }
}

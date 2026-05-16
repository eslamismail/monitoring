import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import Device from '#models/device'

export default class SubscriptionLimitMiddleware {
  public async handle(ctx: HttpContext, next: NextFn) {
    const user = ctx.auth.user

    if (!user) {
      return ctx.response.unauthorized({ message: 'Authentication required' })
    }

    // Admins have no limits
    if (
      (await user.hasRole('admin')) ||
      (await user.hasRole('super_admin')) ||
      (await user.hasRole('superadmin'))
    ) {
      return await next()
    }

    const plan = await user.getActivePlan()

    // If no active plan, we might want to default to a free plan or block
    if (!plan) {
      // For now, let's assume every user should have at least a Silver plan.
      // If we don't have one, we can either block or auto-assign.
      // Let's block for safety and expect a seeder/registration logic to handle assignment.
      return ctx.response.forbidden({
        message: 'No active subscription found. Please subscribe to a plan to add devices.',
      })
    }

    const result = await Device.query().where('user_id', user.id).count('* as total')
    const totalDevices = Number(result[0].$extras.total || 0)

    if (totalDevices >= plan.max_devices) {
      return ctx.response.paymentRequired({
        message: `You have reached the limit of ${plan.max_devices} devices for your ${plan.name} plan. Please upgrade your plan to add more servers.`,
        limit_reached: true,
        current_plan: plan.name,
        limit: plan.max_devices,
      })
    }

    return next()
  }
}

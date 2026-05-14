import type { HttpContext } from '@adonisjs/core/http'
import SubscriptionPlan from '#models/subscription_plan'
import Subscription from '#models/subscription'
import { DateTime } from 'luxon'
import BaseController from '#controllers/base_controller'

export default class SubscriptionsController extends BaseController {
  /**
   * List all active subscription plans
   */
  async plans(ctx: HttpContext) {
    const plans = await SubscriptionPlan.query().where('is_active', true)
    return this.success(ctx, plans)
  }

  /**
   * Get current user's subscription plan
   */
  async current(ctx: HttpContext) {
    const user = ctx.auth.user!
    await user.load('subscription', (q) => q.preload('plan'))
    return this.success(ctx, user.subscription?.plan || null)
  }

  /**
   * Subscribe user to a plan
   */
  async subscribe(ctx: HttpContext) {
    const user = ctx.auth.user!
    const planId = ctx.request.input('plan_id')

    // PREVENT ADMINS FROM SUBSCRIBING
    await user.load('userRoles')
    const isAdmin = user.userRoles.some((r) =>
      ['admin', 'super_admin', 'superadmin'].includes(r.slug)
    )
    if (isAdmin) {
      return this.error(ctx, 'Admins cannot have personal subscriptions', 403)
    }

    // Find the plan
    const plan = await SubscriptionPlan.findOrFail(planId)

    // Update or create subscription
    const subscription = await Subscription.updateOrCreate(
      { user_id: user.id },
      {
        plan_id: plan.id,
        status: 'active',
        start_date: DateTime.now(),
        // Simple logic for trial or duration
        end_date: DateTime.now().plus({ months: 1 }),
      }
    )

    return this.success(ctx, subscription, 'Subscription updated successfully')
  }

  /**
   * Create a new plan (Admin only)
   */
  async store(ctx: HttpContext) {
    const data = ctx.request.all()
    const plan = await SubscriptionPlan.create(data)
    return this.success(ctx, plan, 'Plan created successfully')
  }

  /**
   * Update a plan (Admin only)
   */
  async update(ctx: HttpContext) {
    const plan = await SubscriptionPlan.findOrFail(ctx.params.id)
    const data = ctx.request.all()
    plan.merge(data)
    await plan.save()
    return this.success(ctx, plan, 'Plan updated successfully')
  }

  /**
   * Delete a plan (Admin only)
   */
  async destroy(ctx: HttpContext) {
    const plan = await SubscriptionPlan.findOrFail(ctx.params.id)
    await plan.delete()
    return this.success(ctx, null, 'Plan deleted successfully')
  }
}

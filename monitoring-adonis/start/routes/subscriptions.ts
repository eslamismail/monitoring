import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
import SubscriptionPlan from '#models/subscription_plan'
import Subscription from '#models/subscription'
import { DateTime } from 'luxon'

router.group(() => {
  router.get('/subscription-plans', async () => {
    return await SubscriptionPlan.query().where('is_active', true)
  })

  router.get('/subscription/current', async ({ auth }) => {
    const user = auth.user!
    await user.load('subscription', (q) => q.preload('plan'))
    return user.subscription?.plan || null
  })

  router.post('/subscription/subscribe', async ({ auth, request, response }) => {
    const user = auth.user!
    const planId = request.input('plan_id')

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
        end_date: DateTime.now().plus({ months: 1 })
      }
    )

    return subscription
  }).use(middleware.auth())

}).prefix('/api')

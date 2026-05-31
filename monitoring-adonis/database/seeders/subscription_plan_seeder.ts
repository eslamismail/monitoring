import { BaseSeeder } from '@adonisjs/lucid/seeders'
import SubscriptionPlan from '#models/subscription_plan'

export default class extends BaseSeeder {
  public async run() {
    await SubscriptionPlan.updateOrCreateMany('slug', [
      {
        name: 'Silver',
        slug: 'silver',
        max_devices: 3,
        retention_days: 30,
        price: 0,
        billing_cycle: 'monthly',
        features: JSON.stringify([
          'Up to 3 Servers',
          '30 Days Data Retention',
          'Basic Alerting',
          'Standard Support',
        ]),
        is_active: true,
      },
      {
        name: 'Gold',
        slug: 'gold',
        max_devices: 5,
        retention_days: 60,
        price: 29.99,
        billing_cycle: 'monthly',
        features: JSON.stringify([
          'Up to 5 Servers',
          '60 Days Data Retention',
          'Advanced AI Alerts',
          'Priority Support',
          'Database Monitoring',
          'Webservers',
        ]),
        is_active: true,
      },
      {
        name: 'On-Prem',
        slug: 'on-prem',
        max_devices: 999,
        retention_days: 365,
        price: 99.99,
        billing_cycle: 'annually',
        features: JSON.stringify([
          'Unlimited/High Server Count',
          '365 Days Data Retention',
          'Full AI Suite',
          '24/7 Dedicated Support',
          'Custom Reporting',
          'Webservers',
        ]),
        is_active: true,
      },
    ])
  }
}

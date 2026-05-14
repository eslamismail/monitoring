<template>
  <div class="min-h-screen bg-slate-950 text-white p-8">
    <div class="max-w-7xl mx-auto">
      <!-- Header -->
      <div class="text-center mb-16">
        <h1 class="text-5xl font-extrabold mb-4 bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
          Choose Your Monitoring Scale
        </h1>
        <p class="text-slate-400 text-lg max-w-2xl mx-auto">
          Scale your infrastructure monitoring with powerful AI-driven insights and unlimited potential.
        </p>
      </div>

      <!-- Pricing Grid -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
        <PlanCard
          v-for="plan in plans"
          :key="plan.id"
          :plan="plan"
          :is-popular="plan.slug === 'gold'"
          :is-current="currentPlan?.id === plan.id"
          @select="handleUpgrade"
        />
      </div>

      <!-- Comparison Table (Optional/Future) -->
      <div class="rounded-3xl bg-white/5 border border-white/10 p-8 overflow-hidden">
        <h2 class="text-2xl font-bold mb-8 text-center">Detailed Comparison</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left">
            <thead>
              <tr class="border-b border-white/10">
                <th class="py-4 px-6 text-slate-400 font-medium">Feature</th>
                <th class="py-4 px-6 text-slate-400 font-medium">Silver</th>
                <th class="py-4 px-6 text-slate-400 font-medium">Gold</th>
                <th class="py-4 px-6 text-slate-400 font-medium">On-Prem</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="feature in comparisonFeatures" :key="feature.name" class="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                <td class="py-4 px-6 font-medium text-slate-200">{{ feature.name }}</td>
                <td class="py-4 px-6 text-slate-400">{{ feature.silver }}</td>
                <td class="py-4 px-6 text-slate-400 font-semibold text-indigo-400">{{ feature.gold }}</td>
                <td class="py-4 px-6 text-slate-400">{{ feature.onPrem }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import PlanCard from '@components/PlanCard.vue'
import axios from 'axios'

const plans = ref<any[]>([])
const currentPlan = ref<any>(null)

const comparisonFeatures = [
  { name: 'Max Devices', silver: '3 Servers', gold: '5 Servers', onPrem: 'Unlimited*' },
  { name: 'Data Retention', silver: '30 Days', gold: '60 Days', onPrem: 'Custom (Default 365)' },
  { name: 'AI Anomalies', silver: 'Basic', gold: 'Advanced', onPrem: 'Full Suite' },
  { name: 'Support', silver: 'Standard', gold: 'Priority', onPrem: '24/7 Dedicated' },
  { name: 'Custom OIDs', silver: 'No', gold: 'Yes', onPrem: 'Yes' },
  { name: 'Docker Support', silver: 'No', gold: 'Yes', onPrem: 'Yes' },
]

onMounted(async () => {
  try {
    const [plansRes, currentRes] = await Promise.all([
      axios.get('/api/subscription-plans'),
      axios.get('/api/subscription/current')
    ])
    plans.value = plansRes.data
    currentPlan.value = currentRes.data
  } catch (error) {
    console.error('Failed to fetch plans', error)
  }
})

const handleUpgrade = (plan: any) => {
  console.log('Upgrading to', plan.name)
  // Logic to redirect to checkout or update subscription
}
</script>

<style scoped>
/* Smooth scroll behavior */
html {
  scroll-behavior: smooth;
}
</style>

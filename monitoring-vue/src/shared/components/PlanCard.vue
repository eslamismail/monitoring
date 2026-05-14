<template>
  <div
    class="relative flex flex-col p-8 rounded-3xl transition-all duration-500 group"
    :class="[
      isPopular
        ? 'bg-gradient-to-br from-indigo-600/20 to-purple-600/20 border-2 border-indigo-500/50 scale-105 z-10'
        : 'bg-white/5 border border-white/10 hover:border-white/20 hover:bg-white/[0.07]',
    ]"
  >
    <!-- Popular Badge -->
    <div
      v-if="isPopular"
      class="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-indigo-500 text-white text-xs font-bold rounded-full tracking-wider uppercase shadow-lg shadow-indigo-500/50"
    >
      Most Popular
    </div>

    <!-- Header -->
    <div class="mb-8">
      <h3 class="text-2xl font-bold text-white mb-2">{{ plan.name }}</h3>
      <p class="text-slate-400 text-sm leading-relaxed">
        {{ plan.description || 'Perfect for your growing infrastructure' }}
      </p>
    </div>

    <!-- Price -->
    <div class="flex items-baseline gap-1 mb-8">
      <span class="text-4xl font-bold text-white">${{ plan.price }}</span>
      <span class="text-slate-400 text-sm">/ {{ plan.billing_cycle === 'monthly' ? 'mo' : 'yr' }}</span>
    </div>

    <!-- Features -->
    <ul class="flex-1 space-y-4 mb-10">
      <li v-for="(feature, index) in parsedFeatures" :key="index" class="flex items-start gap-3 group/item">
        <div class="mt-1 p-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-3.5 w-3.5"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clip-rule="evenodd"
            />
          </svg>
        </div>
        <span class="text-sm text-slate-300 group-hover/item:text-white transition-colors">
          {{ feature }}
        </span>
      </li>
    </ul>

    <!-- Action -->
    <button
      @click="$emit('select', plan)"
      class="w-full py-4 rounded-2xl font-bold transition-all duration-300"
      :class="[
        isCurrent
          ? 'bg-white/10 text-white cursor-default'
          : isPopular
          ? 'bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/30'
          : 'bg-white text-slate-900 hover:bg-slate-200',
      ]"
      :disabled="isCurrent"
    >
      {{ isCurrent ? 'Current Plan' : 'Upgrade Plan' }}
    </button>

    <!-- Background Decoration -->
    <div
      v-if="isPopular"
      class="absolute inset-0 -z-10 bg-indigo-500/20 blur-[80px] rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-700"
    ></div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  plan: any
  isPopular?: boolean
  isCurrent?: boolean
}>()

defineEmits(['select'])

const parsedFeatures = computed(() => {
  if (typeof props.plan.features === 'string') {
    try {
      return JSON.parse(props.plan.features)
    } catch {
      return []
    }
  }
  return props.plan.features || []
})
</script>

<style scoped>
.group:hover {
  transform: translateY(-8px);
}
</style>

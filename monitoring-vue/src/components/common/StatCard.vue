<script setup lang="ts">
defineProps({
  value: { type: [String, Number], required: true },
  label: { type: String, required: true },
  icon: { type: String, default: "" },
  iconColor: { type: String, default: "primary" },
  color: { type: String, default: "primary" },
  clickable: { type: Boolean, default: false },
  suffix: { type: String, default: "" },
  trend: { type: String, default: "" },
  trendColor: { type: String, default: "success" },
});

defineEmits(["click"]);
</script>

<template>
  <v-card
    elevation="0"
    :class="[
      'stat-card h-100',
      `stat-card--${color}`,
      { 'cursor-pointer': clickable },
    ]"
    @click="$emit('click')"
  >
    <div class="stat-card__content pa-5">
      <div class="d-flex align-center justify-space-between mb-4">
        <v-avatar
          :color="color"
          variant="tonal"
          size="48"
          class="stat-card__icon-wrap"
        >
          <v-icon :color="iconColor" size="24">{{ icon }}</v-icon>
        </v-avatar>

        <div
          v-if="trend"
          :class="`text-caption font-weight-bold text-${trendColor}`"
        >
          {{ trend }}
        </div>
      </div>

      <div class="stat-card__body">
        <div class="d-flex align-baseline">
          <span class="text-h4 font-weight-black mr-1">{{ value }}</span>
          <span
            v-if="suffix"
            class="text-subtitle-1 font-weight-medium text-medium-emphasis"
            >{{ suffix }}</span
          >
        </div>
        <div
          class="text-subtitle-2 font-weight-medium text-medium-emphasis mt-1"
        >
          {{ label }}
        </div>
      </div>
    </div>

    <!-- Subtle background accent -->
    <div class="stat-card__accent" :class="`bg-${color}`"></div>
  </v-card>
</template>

<style scoped>
.stat-card {
  position: relative;
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 16px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-surface), 0.9) 0%,
    rgba(var(--v-theme-surface), 0.7) 100%
  );
  backdrop-filter: blur(8px);
}

.stat-card:hover {
  transform: translateY(-4px);
  border-color: rgba(var(--v-theme-primary), 0.2);
  box-shadow: 0 12px 24px -8px rgba(0, 0, 0, 0.15) !important;
}

.stat-card__content {
  position: relative;
  z-index: 1;
}

.stat-card__icon-wrap {
  transition: transform 0.3s ease;
}

.stat-card:hover .stat-card__icon-wrap {
  transform: scale(1.1) rotate(-5deg);
}

.stat-card__accent {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 4px;
  opacity: 0.1;
  transition: opacity 0.3s ease;
}

.stat-card:hover .stat-card__accent {
  opacity: 0.3;
}

/* Glassmorphism effects for different colors */
.stat-card--primary {
  border-left: 4px solid rgb(var(--v-theme-primary));
}
.stat-card--success {
  border-left: 4px solid rgb(var(--v-theme-success));
}
.stat-card--warning {
  border-left: 4px solid rgb(var(--v-theme-warning));
}
.stat-card--error {
  border-left: 4px solid rgb(var(--v-theme-error));
}
.stat-card--info {
  border-left: 4px solid rgb(var(--v-theme-info));
}
</style>

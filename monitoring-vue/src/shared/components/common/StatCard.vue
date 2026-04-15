<template>
  <div
    class="stat-card"
    :class="[{ 'is-clickable': clickable && !loading }, `stat-card--${color}`]"
    @click="!loading && clickable && $emit('click')"
  >
    <div v-if="loading" class="stat-card__skeleton">
      <v-skeleton-loader type="article" class="bg-transparent" />
    </div>
    <div v-else class="stat-card__inner">
      <div class="stat-card__top">
        <div
          class="stat-card__icon-wrap"
          :class="`stat-card__icon-wrap--${color}`"
        >
          <v-icon :color="color" size="18">{{ icon }}</v-icon>
        </div>
        <span class="stat-card__label">{{ label }}</span>
      </div>
      <div class="stat-card__bottom">
        <div class="stat-card__value-group">
          <span class="stat-card__value">{{ value }}</span>
          <span v-if="suffix" class="stat-card__suffix">{{ suffix }}</span>
        </div>
        <div
          v-if="sparklineData && sparklineData.length > 0"
          class="stat-card__sparkline"
        >
          <Sparkline :data="sparklineData" :color="color" />
        </div>
        <div v-else-if="suffix === '%'" class="stat-card__circle">
          <v-progress-circular
            :model-value="Number(value)"
            :color="color"
            :size="38"
            :width="3"
            class="stat-card__progress"
          >
            <!-- Removed redundant inner text -->
          </v-progress-circular>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Sparkline from "./Sparkline.vue";

defineProps<{
  label: string;
  value: string | number;
  suffix?: string;
  icon: string;
  color?: string;
  clickable?: boolean;
  sparklineData?: number[];
  loading?: boolean;
}>();

defineEmits(["click"]);
</script>

<style scoped>
.stat-card {
  height: 100%;
  border-radius: 20px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  padding: 24px;
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
  box-shadow: 0 4px 24px -8px rgba(0, 0, 0, 0.12);
}

/* Subtle background glow */
.stat-card::before {
  content: "";
  position: absolute;
  top: -20%;
  right: -10%;
  width: 100px;
  height: 100px;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.05) 0%,
    transparent 70%
  );
  z-index: 0;
  pointer-events: none;
}
.stat-card--info::before {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-info), 0.05) 0%,
    transparent 70%
  );
}
.stat-card--warning::before {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-warning), 0.05) 0%,
    transparent 70%
  );
}
.stat-card--error::before {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-error), 0.05) 0%,
    transparent 70%
  );
}

.stat-card::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(
    145deg,
    rgba(var(--v-theme-on-surface), 0.12),
    transparent 40%,
    transparent 60%,
    rgba(var(--v-theme-on-surface), 0.06)
  );
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  mask-composite: xor;
  -webkit-mask-composite: destination-out;
  pointer-events: none;
  z-index: 1;
}

.is-clickable {
  cursor: pointer;
}

.is-clickable:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-on-surface), 0.15);
  transform: translateY(-5px);
  box-shadow: 0 12px 32px -12px rgba(0, 0, 0, 0.2);
}

.stat-card__inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.stat-card__top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stat-card__icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  transition: all 0.3s ease;
}

.stat-card:hover .stat-card__icon-wrap {
  transform: scale(1.1) rotate(-5deg);
}

.stat-card__icon-wrap--primary {
  background: rgba(var(--v-theme-primary), 0.08);
  border-color: rgba(var(--v-theme-primary), 0.15);
}
.stat-card__icon-wrap--info {
  background: rgba(var(--v-theme-info), 0.08);
  border-color: rgba(var(--v-theme-info), 0.15);
}
.stat-card__icon-wrap--warning {
  background: rgba(var(--v-theme-warning), 0.08);
  border-color: rgba(var(--v-theme-warning), 0.15);
}
.stat-card__icon-wrap--error {
  background: rgba(var(--v-theme-error), 0.08);
  border-color: rgba(var(--v-theme-error), 0.15);
}

.stat-card__label {
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.15em;
  color: rgba(var(--v-theme-on-surface), 0.35);
}

.stat-card__bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.stat-card__value-group {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.stat-card__value {
  font-size: 2.2rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-family: "Outfit", "Inter", sans-serif;
}

.stat-card__suffix {
  font-size: 0.9rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.stat-card__sparkline {
  flex: 1;
  height: 40px;
  max-width: 120px;
}

.stat-card__circle {
  display: flex;
  align-items: center;
  justify-content: center;
}

.stat-card__progress {
  opacity: 0.8;
  filter: drop-shadow(0 0 4px rgba(var(--v-theme-on-surface), 0.1));
}
</style>

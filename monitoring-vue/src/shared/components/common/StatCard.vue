<template>
  <div
    class="stat-card"
    :class="{ 'is-clickable': clickable && !loading }"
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
            :size="36"
            :width="3"
          >
            <span class="stat-card__circle-val">{{ value }}</span>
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
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  padding: 18px 20px;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
}

.stat-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(var(--v-theme-primary), 0.2),
    transparent
  );
  opacity: 0;
  transition: opacity 0.2s ease;
}

.is-clickable {
  cursor: pointer;
}

.is-clickable:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-primary), 0.2);
  transform: translateY(-2px);
}

.is-clickable:hover::before {
  opacity: 1;
}

.stat-card__skeleton {
  height: 80px;
}

.stat-card__inner {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stat-card__top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.stat-card__icon-wrap {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.stat-card__icon-wrap--primary {
  background: rgba(var(--v-theme-primary), 0.15);
}
.stat-card__icon-wrap--success {
  background: rgba(var(--v-theme-success), 0.15);
}
.stat-card__icon-wrap--warning {
  background: rgba(var(--v-theme-warning), 0.15);
}
.stat-card__icon-wrap--error {
  background: rgba(var(--v-theme-error), 0.15);
}
.stat-card__icon-wrap--info {
  background: rgba(var(--v-theme-info), 0.15);
}
.stat-card__icon-wrap--secondary {
  background: rgba(var(--v-theme-secondary), 0.15);
}

.stat-card__label {
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-card__bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.stat-card__value-group {
  display: flex;
  align-items: baseline;
  gap: 3px;
}

.stat-card__value {
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1;
  color: rgba(var(--v-theme-on-surface), 0.95);
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.stat-card__suffix {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.stat-card__sparkline {
  width: 80px;
  height: 36px;
  flex-shrink: 0;
}

.stat-card__circle {
  flex-shrink: 0;
}

.stat-card__circle-val {
  font-size: 0.65rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
}
</style>

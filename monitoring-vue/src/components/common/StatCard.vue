<template>
  <div
    class="stat-card-wrapper"
    :class="{ 'is-clickable': clickable && !loading }"
    @click="!loading && clickable && $emit('click')"
  >
    <v-card class="minimal-card" variant="flat">
      <v-skeleton-loader
        v-if="loading"
        type="article"
        class="bg-transparent"
        height="100%"
      ></v-skeleton-loader>
      <div v-else class="card-layout">
        <!-- Main Info Section -->
        <div class="info-section">
          <div class="header-group">
            <div class="icon-box" :class="`icon-box--${color}`">
              <v-icon :color="color" size="20">{{ icon }}</v-icon>
            </div>
            <span class="label-text">{{ label }}</span>
          </div>

          <div class="value-group">
            <h3 class="value-text">
              {{ value
              }}<span v-if="suffix" class="suffix-text">{{ suffix }}</span>
            </h3>
          </div>
        </div>

        <!-- Visualization Section (Right Side) -->
        <div class="viz-section">
          <div
            v-if="sparklineData && sparklineData.length > 0"
            class="sparkline-container"
          >
            <Sparkline :data="sparklineData" :color="color" />
          </div>

          <div v-else-if="suffix === '%'" class="progress-box">
            <v-progress-circular
              :model-value="Number(value)"
              :color="color"
              :size="38"
              :width="3"
            >
              <span class="progress-val">{{ value }}</span>
            </v-progress-circular>
          </div>
        </div>
      </div>
    </v-card>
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
.stat-card-wrapper {
  height: 100%;
  transition: transform 0.2s ease;
}

.is-clickable {
  cursor: pointer;
}

.is-clickable:hover {
  transform: translateY(-2px);
}

.minimal-card {
  background: rgba(var(--v-theme-on-surface), 0.03) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08) !important;
  border-radius: 12px !important;
  padding: 16px;
  height: 100%;
  transition: all 0.2s ease;
}

.is-clickable:hover .minimal-card {
  background: rgba(var(--v-theme-on-surface), 0.05) !important;
  border-color: rgba(var(--v-theme-on-surface), 0.15) !important;
}

.card-layout {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.info-section {
  flex: 1;
  min-width: 0;
}

.header-group {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.icon-box {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.icon-box--primary {
  background: rgba(var(--v-theme-primary), 0.1);
}
.icon-box--success {
  background: rgba(var(--v-theme-success), 0.1);
}
.icon-box--warning {
  background: rgba(var(--v-theme-warning), 0.1);
}
.icon-box--error {
  background: rgba(var(--v-theme-error), 0.1);
}
.icon-box--info {
  background: rgba(var(--v-theme-info), 0.1);
}

.label-text {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.5);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.value-group {
  display: flex;
  align-items: baseline;
}

.value-text {
  font-size: 1.5rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.95);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.suffix-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
  margin-left: 2px;
}

.viz-section {
  flex-shrink: 0;
}

.sparkline-container {
  width: 80px;
  height: 40px;
}

.progress-box {
  display: flex;
  align-items: center;
  justify-content: center;
}

.progress-val {
  font-size: 0.7rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
}
</style>

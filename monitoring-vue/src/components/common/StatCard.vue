<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps({
  value: { type: [String, Number], required: true },
  label: { type: String, required: true },
  icon: { type: String, default: "" },
  iconColor: { type: String, default: "" },
  color: { type: String, default: "primary" },
  clickable: { type: Boolean, default: false },
  suffix: { type: String, default: "" },
  trend: { type: String, default: "" },
  trendColor: { type: String, default: "success" },
});

defineEmits(["click"]);

const numericValue = computed(() => {
  const n = Number(props.value);
  return isNaN(n) ? null : n;
});

const showProgress = computed(
  () => props.suffix === "%" && numericValue.value !== null,
);

const progressColor = computed(() => {
  if (!showProgress.value) return props.color;
  const v = numericValue.value!;
  if (props.color === "error" || props.color === "warning") return props.color;
  if (v > 85) return "error";
  if (v > 65) return "warning";
  return props.color;
});

const resolvedIconColor = computed(() => props.iconColor || props.color);

const isHovered = ref(false);
</script>

<template>
  <div
    class="premium-card-wrapper"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
    @click="$emit('click')"
    :class="{ 'is-clickable': clickable }"
  >
    <!-- Background Ambient Glow -->
    <div
      class="ambient-glow"
      :class="[`ambient-glow--${color}`, { 'ambient-glow--active': isHovered }]"
    ></div>

    <v-card elevation="0" class="premium-glass-card h-100">
      <div class="card-content">
        <!-- Top row: Icon + Trend/Progress -->
        <div
          class="d-flex align-center justify-space-between mb-5 relative z-10"
        >
          <!-- Icon with Glowing Ring -->
          <div class="icon-wrapper">
            <div class="icon-ring" :class="`icon-ring--${color}`"></div>
            <div class="icon-background" :class="`icon-bg--${color}`">
              <v-icon :color="resolvedIconColor" size="22">{{ icon }}</v-icon>
            </div>
          </div>

          <!-- Circular progress for percentage values -->
          <div v-if="showProgress" class="progress-ring-container relative">
            <v-progress-circular
              :model-value="100"
              color="rgba(var(--v-theme-on-surface), 0.05)"
              :size="46"
              :width="3"
              class="progress-ring-track absolute"
            ></v-progress-circular>
            <v-progress-circular
              :model-value="numericValue || 0"
              :color="progressColor"
              :size="46"
              :width="3"
              bg-color="transparent"
              class="progress-ring-value"
              rounded
            >
              <span class="progress-text" :class="`text-${progressColor}`">
                {{ numericValue }}
              </span>
            </v-progress-circular>
          </div>

          <div
            v-else-if="trend"
            class="trend-badge"
            :class="`trend-badge--${trendColor}`"
          >
            {{ trend }}
          </div>
        </div>

        <!-- Value + Suffix -->
        <div class="value-container relative z-10">
          <span class="value-text">{{ value }}</span>
          <span v-if="suffix" class="suffix-text">{{ suffix }}</span>
        </div>

        <!-- Label -->
        <div class="label-text relative z-10">{{ label }}</div>
      </div>

      <!-- Animated Border Sweep -->
      <div class="border-sweep" :class="`border-sweep--${color}`"></div>
    </v-card>
  </div>
</template>

<style scoped>
/* ——— Wrapper & Glow ——— */
.premium-card-wrapper {
  position: relative;
  height: 100%;
  border-radius: 20px;
  perspective: 1000px;
}

.is-clickable {
  cursor: pointer;
}

.is-clickable:active .premium-glass-card {
  transform: scale(0.98) translateY(2px);
}

.ambient-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 120%;
  height: 120%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  filter: blur(40px);
  opacity: 0.15;
  transition: all 0.6s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
  z-index: 0;
}

.ambient-glow--active {
  opacity: 0.35;
  filter: blur(50px);
  width: 140%;
  height: 140%;
}

.ambient-glow--primary {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.8),
    transparent 70%
  );
}
.ambient-glow--success {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-success), 0.8),
    transparent 70%
  );
}
.ambient-glow--warning {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-warning), 0.8),
    transparent 70%
  );
}
.ambient-glow--error {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-error), 0.8),
    transparent 70%
  );
}
.ambient-glow--info {
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-info), 0.8),
    transparent 70%
  );
}

/* ——— Glass Card ——— */
.premium-glass-card {
  position: relative;
  z-index: 1;
  background: rgba(var(--v-theme-surface), 0.6) !important;
  backdrop-filter: blur(28px);
  -webkit-backdrop-filter: blur(28px);
  border-radius: 20px !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  box-shadow:
    0 4px 24px -8px rgba(0, 0, 0, 0.1),
    inset 0 1px 1px rgba(255, 255, 255, 0.1) !important;
  overflow: hidden;
  transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1);
}

.premium-card-wrapper:hover .premium-glass-card {
  transform: translateY(-5px);
  box-shadow:
    0 12px 32px -12px rgba(0, 0, 0, 0.15),
    0 2px 8px -4px rgba(0, 0, 0, 0.05),
    inset 0 1px 1px rgba(255, 255, 255, 0.2) !important;
  border-color: rgba(var(--v-theme-on-surface), 0.15);
}

.card-content {
  padding: 24px;
}

/* ——— Icon Design ——— */
.icon-wrapper {
  position: relative;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-ring {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-radius: 14px;
  border: 2px solid transparent;
  transition: all 0.5s ease;
  transform: rotate(-15deg) scale(0.95);
  opacity: 0.5;
}

.premium-card-wrapper:hover .icon-ring {
  transform: rotate(0deg) scale(1.1);
  opacity: 1;
}

.icon-ring--primary {
  border-color: rgba(var(--v-theme-primary), 0.4);
}
.icon-ring--success {
  border-color: rgba(var(--v-theme-success), 0.4);
}
.icon-ring--warning {
  border-color: rgba(var(--v-theme-warning), 0.4);
}
.icon-ring--error {
  border-color: rgba(var(--v-theme-error), 0.4);
}
.icon-ring--info {
  border-color: rgba(var(--v-theme-info), 0.4);
}

.icon-background {
  position: relative;
  z-index: 2;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.premium-card-wrapper:hover .icon-background {
  transform: scale(1.08);
}

.icon-bg--primary {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.15),
    rgba(var(--v-theme-primary), 0.05)
  );
}
.icon-bg--success {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-success), 0.15),
    rgba(var(--v-theme-success), 0.05)
  );
}
.icon-bg--warning {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-warning), 0.15),
    rgba(var(--v-theme-warning), 0.05)
  );
}
.icon-bg--error {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-error), 0.15),
    rgba(var(--v-theme-error), 0.05)
  );
}
.icon-bg--info {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-info), 0.15),
    rgba(var(--v-theme-info), 0.05)
  );
}

/* ——— Progress Ring ——— */
.progress-ring-container {
  width: 46px;
  height: 46px;
}
.progress-ring-track {
  top: 0;
  left: 0;
}
.progress-ring-value {
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.1));
}
.progress-text {
  font-size: 0.75rem;
  font-weight: 800;
}

/* ——— Typography ——— */
.value-container {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-bottom: 4px;
}

.value-text {
  font-size: 2.25rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  color: rgba(var(--v-theme-on-surface), 0.95);
  font-variant-numeric: tabular-nums;
  background: linear-gradient(
    to bottom right,
    rgba(var(--v-theme-on-surface), 1),
    rgba(var(--v-theme-on-surface), 0.7)
  );
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.suffix-text {
  font-size: 1rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.label-text {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* ——— Animated Border Sweep ——— */
.border-sweep {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 3px;
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
  border-radius: 0 0 20px 20px;
}

.premium-card-wrapper:hover .border-sweep {
  transform: scaleX(1);
}

.border-sweep--primary {
  background: linear-gradient(90deg, transparent, rgb(var(--v-theme-primary)));
}
.border-sweep--success {
  background: linear-gradient(90deg, transparent, rgb(var(--v-theme-success)));
}
.border-sweep--warning {
  background: linear-gradient(90deg, transparent, rgb(var(--v-theme-warning)));
}
.border-sweep--error {
  background: linear-gradient(90deg, transparent, rgb(var(--v-theme-error)));
}
.border-sweep--info {
  background: linear-gradient(90deg, transparent, rgb(var(--v-theme-info)));
}
.border-sweep--grey {
  background: linear-gradient(
    90deg,
    transparent,
    rgba(var(--v-theme-on-surface), 0.3)
  );
}

/* Useful utilities */
.relative {
  position: relative;
}
.absolute {
  position: absolute;
}
.z-10 {
  z-index: 10;
}
</style>

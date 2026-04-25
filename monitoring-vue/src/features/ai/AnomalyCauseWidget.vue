<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { Device } from "@types";

const props = defineProps<{
  devices: Device[];
  loading?: boolean;
}>();

const router = useRouter();

const anomalousDevices = computed(() => {
  if (props.loading) return [];
  return props.devices
    .filter(
      (d) =>
        d.latest_prediction &&
        d.latest_prediction.is_validated === false &&
        d.latest_prediction.feature_importance?.top_cause,
    )
    .map((d) => ({
      id: d.id,
      name: d.name,
      ip: d.ip_address,
      cause: d.latest_prediction.feature_importance.top_cause,
      confidence: d.latest_prediction.feature_importance.cause_confidence || 85,
      severity: d.latest_prediction.status || "warning",
    }));
});

const getIcon = (cause: string) => {
  if (cause.includes("CPU")) return "mdi-cpu-64-bit";
  if (cause.includes("Memory")) return "mdi-memory";
  if (cause.includes("Disk")) return "mdi-harddisk";
  if (cause.includes("Network")) return "mdi-lan-connect";
  if (cause.includes("System")) return "mdi-cog-sync";
  return "mdi-brain";
};

const goToAiInsights = () => {
  router.push({ name: "ai.insights" });
};
</script>

<template>
  <div v-if="loading" class="anomaly-widget-container">
    <v-skeleton-loader
      type="list-item-avatar-two-line"
      class="bg-transparent"
    ></v-skeleton-loader>
  </div>
  <div v-else-if="anomalousDevices.length > 0" class="anomaly-widget-container">
    <div class="widget-header d-flex align-center justify-space-between mb-4">
      <div class="d-flex align-center">
        <v-icon color="error" class="mr-2 pulse-icon"
          >mdi-shield-alert-outline</v-icon
        >
        <span
          class="text-caption font-weight-black tracking-widest text-uppercase opacity-60"
          >Anomaly Root Cause</span
        >
      </div>
      <v-btn
        variant="text"
        size="x-small"
        color="primary"
        @click="goToAiInsights"
      >
        Details <v-icon end size="14">mdi-arrow-right</v-icon>
      </v-btn>
    </div>

    <div class="anomaly-scroll-area">
      <div
        v-for="device in anomalousDevices"
        :key="device.id"
        class="anomaly-card pa-4 mb-3 rounded-xl border-hover"
      >
        <div class="d-flex align-start gap-4">
          <div
            class="cause-icon-box rounded-lg pa-2"
            :class="`is-${device.severity}`"
          >
            <v-icon :icon="getIcon(device.cause)" size="20"></v-icon>
          </div>
          <div class="flex-grow-1 min-width-0">
            <div class="d-flex justify-space-between align-center mb-1">
              <span class="text-body-2 font-weight-bold text-truncate">{{
                device.name
              }}</span>
              <span class="text-[10px] font-mono opacity-40">{{
                device.ip
              }}</span>
            </div>
            <div class="cause-label d-flex align-center gap-2">
              <span class="text-error font-weight-black text-[11px]">{{
                device.cause
              }}</span>
              <v-divider vertical length="10" class="opacity-20"></v-divider>
              <span class="text-[10px] font-mono opacity-60"
                >{{ device.confidence }}% Confidence</span
              >
            </div>
          </div>
        </div>

        <div class="neural-progress-track mt-3">
          <div
            class="neural-progress-fill"
            :style="{ width: `${device.confidence}%` }"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.anomaly-widget-container {
  background: rgba(var(--v-theme-error), 0.03);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--v-theme-error), 0.12);
  padding: 24px;
  border-radius: 20px;
  position: relative;
  overflow: hidden;
  box-shadow: 0 8px 32px -12px rgba(var(--v-theme-error), 0.15);
}

.anomaly-widget-container::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 3px;
  background: linear-gradient(
    90deg,
    transparent,
    rgb(var(--v-theme-error)),
    transparent
  );
  animation: scan-line 4s infinite linear;
  box-shadow: 0 0 10px rgba(var(--v-theme-error), 0.5);
}

@keyframes scan-line {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.pulse-icon {
  animation: pulse-op 2s infinite cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes pulse-op {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
    filter: drop-shadow(0 0 2px rgb(var(--v-theme-error)));
  }
  50% {
    opacity: 0.5;
    transform: scale(0.9);
    filter: drop-shadow(0 0 0 transparent);
  }
}

.anomaly-scroll-area {
  max-height: 280px;
  overflow-y: auto;
  padding-right: 4px;
}

.anomaly-scroll-area::-webkit-scrollbar {
  width: 4px;
}
.anomaly-scroll-area::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-error), 0.2);
  border-radius: 4px;
}

.anomaly-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  backdrop-filter: blur(4px);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  border-radius: 16px;
}

.anomaly-card:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-color: rgba(var(--v-theme-error), 0.3);
  transform: translateY(-3px) scale(1.01);
  box-shadow: 0 10px 20px -10px rgba(var(--v-theme-error), 0.2);
}

.cause-icon-box {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.5);
  border-radius: 10px;
}

.cause-icon-box.is-critical {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
  border: 1px solid rgba(var(--v-theme-error), 0.1);
}

.cause-icon-box.is-warning {
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
  border: 1px solid rgba(var(--v-theme-warning), 0.1);
}

.neural-progress-track {
  height: 3px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 10px;
  overflow: hidden;
  margin-top: 12px;
}

.neural-progress-fill {
  height: 100%;
  background: linear-gradient(
    90deg,
    rgba(var(--v-theme-error), 0.7),
    rgb(var(--v-theme-error))
  );
  box-shadow: 0 0 12px rgba(var(--v-theme-error), 0.4);
  transition: width 1s ease-out;
}

.text-\[10px\] {
  font-size: 10px;
  margin-top: 2px;
}
.text-\[11px\] {
  font-size: 11px;
}

.gap-4 {
  gap: 16px;
}
.gap-2 {
  gap: 8px;
}

.widget-header span {
  letter-spacing: 0.12rem !important;
}
</style>

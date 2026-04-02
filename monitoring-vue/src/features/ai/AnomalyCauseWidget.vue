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
  border: 1px solid rgba(var(--v-theme-error), 0.1);
  padding: 20px;
  border-radius: 16px;
  position: relative;
  overflow: hidden;
}

.anomaly-widget-container::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 4px;
  background: linear-gradient(
    90deg,
    transparent,
    rgb(var(--v-theme-error)),
    transparent
  );
  animation: scan-line 3s infinite linear;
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
  animation: pulse-op 2s infinite;
}

@keyframes pulse-op {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.5;
    transform: scale(0.9);
  }
}

.anomaly-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.anomaly-card:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-color: rgba(var(--v-theme-error), 0.3);
  transform: translateY(-2px);
}

.cause-icon-box {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.cause-icon-box.is-critical {
  background: rgba(var(--v-theme-error), 0.1);
  color: rgb(var(--v-theme-error));
}

.cause-icon-box.is-warning {
  background: rgba(var(--v-theme-warning), 0.1);
  color: rgb(var(--v-theme-warning));
}

.neural-progress-track {
  height: 2px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 2px;
  overflow: hidden;
}

.neural-progress-fill {
  height: 100%;
  background: rgb(var(--v-theme-error));
  box-shadow: 0 0 10px rgba(var(--v-theme-error), 0.5);
}

.text-\[10px\] {
  font-size: 10px;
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
</style>

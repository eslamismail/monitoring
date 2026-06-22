<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import axios from "@utils/axios";
import {
  formatHoursHuman,
  formatDateTime,
  formatDaysHuman,
  getCountdownParts,
} from "@utils/format";
import { useSocket } from "@composables/useSocket";
import { useNotificationStore } from "@stores/notification";
import moment from "moment";

import type { ServerPrediction, Prediction } from "@types";

const loading = ref(true);
const isRefreshing = ref(false);
const servers = ref<ServerPrediction[]>([]);
const trainingStates = ref<Record<number, boolean>>({});
const highlightedServers = ref<Record<number, boolean>>({});
const now = ref(moment());

const notificationStore = useNotificationStore();

const { on, connect } = useSocket();

const fetchPredictions = async (isBackgroundRefresh = false) => {
  // Only skip if this is a background refresh and either initial load or another refresh is in progress
  if (isBackgroundRefresh && (loading.value || isRefreshing.value)) return;

  if (!isBackgroundRefresh) {
    loading.value = true;
  } else {
    isRefreshing.value = true;
  }

  try {
    const { data } = await axios.get("/devices/ai-predictions");
    servers.value = data;
  } catch (error) {
    console.error("Failed to fetch AI predictions:", error);
  } finally {
    loading.value = false;
    isRefreshing.value = false;
  }
};

let refreshTimeout: any = null;
const debouncedFetch = () => {
  if (refreshTimeout) clearTimeout(refreshTimeout);
  refreshTimeout = setTimeout(() => {
    fetchPredictions(true);
  }, 1000);
};

const trainModel = async (server: ServerPrediction) => {
  if (trainingStates.value[server.id]) return;
  trainingStates.value[server.id] = true;
  try {
    const { data } = await axios.post(`/devices/${server.id}/train`);
    if (data.status === "success" || data.success) {
      const result = data.data || data;
      // Update the prediction in the list
      const index = servers.value.findIndex(
        (s) => Number(s.id) === Number(server.id),
      );
      if (index !== -1) {
        if (result.prediction !== undefined)
          servers.value[index].prediction = result.prediction;
        if (result.last_trained_at !== undefined)
          servers.value[index].last_trained_at = result.last_trained_at;
        if (result.next_train_at !== undefined)
          servers.value[index].next_train_at = result.next_train_at;

        // Sync other fields if returned
        if (result.name !== undefined) servers.value[index].name = result.name;
        if (result.status !== undefined)
          servers.value[index].status = result.status;
        if (result.ip_address !== undefined)
          servers.value[index].ip_address = result.ip_address;
        if (result.spec !== undefined) servers.value[index].spec = result.spec;
        if (result.metrics !== undefined)
          servers.value[index].metrics = result.metrics;

        // Trigger highlight animation
        highlightedServers.value[server.id] = true;
        setTimeout(() => {
          highlightedServers.value[server.id] = false;
        }, 5000);
      }
    }
  } catch (error) {
    console.error(`Failed to train model for ${server.name}:`, error);
  } finally {
    trainingStates.value[server.id] = false;
  }
};

onMounted(() => {
  fetchPredictions();
  connect();
  on("ai_insights.updated", (event: any) => {
    const deviceId = event.device_id || event.id;

    // 1. If we have a message, show it in the UI notification
    if (event.message) {
      // Deduplicate notifications: don't show the same message if it was shown < 3s ago
      const lastNotifKey = `last_notif_${event.message}_${deviceId || "global"}`;
      const nowTs = Date.now();
      const lastTs = Number(sessionStorage.getItem(lastNotifKey) || 0);

      if (nowTs - lastTs > 3000) {
        sessionStorage.setItem(lastNotifKey, String(nowTs));
        notificationStore.show(
          event.message,
          (event.color || "success") as any,
          5000,
          event.device_name,
        );
      }
    }

    // 2. Handle refresh signal
    if (event.refresh) {
      debouncedFetch();
      return;
    }

    // 3. If we have rich data for a specific device, update in-place for a "WoW" effect
    if (deviceId) {
      const index = servers.value.findIndex(
        (s) => Number(s.id) === Number(deviceId),
      );
      if (index !== -1) {
        // Update prediction data
        if (event.prediction !== undefined)
          servers.value[index].prediction = event.prediction;
        if (event.last_trained_at !== undefined)
          servers.value[index].last_trained_at = event.last_trained_at;
        if (event.next_train_at !== undefined)
          servers.value[index].next_train_at = event.next_train_at;

        // Update other server fields if provided
        if (event.name !== undefined) servers.value[index].name = event.name;
        if (event.status !== undefined)
          servers.value[index].status = event.status;
        if (event.ip_address !== undefined)
          servers.value[index].ip_address = event.ip_address;
        if (event.spec !== undefined) servers.value[index].spec = event.spec;
        // Trigger highlight animation
        highlightedServers.value[deviceId] = true;
        setTimeout(() => {
          highlightedServers.value[deviceId] = false;
        }, 5000);

        // if (!trainingStates.value[deviceId]) {
        //   // notificationStore.success(
        //   //   `AI Model for ${
        //   //     event.name || servers.value[index].name || "Device"
        //   //   } freshly calibrated`,
        //   //   5000,
        //   // );
        // }
        return;
      }
    }

    // Fallback: Refresh predictions in the background seamlessly when new data arrives
    debouncedFetch();
  });

  // Update clock every second for countdowns
  setInterval(() => {
    now.value = moment();
  }, 1000);
});

const getStatusColor = (status: string | undefined) => {
  if (status === "online" || status === "healthy") return "success";
  if (status === "offline") return "grey";
  if (status === "critical") return "error";
  if (status === "warning") return "warning";
  if (status === "insufficient_data") return "blue-grey";
  if (status === "training") return "primary";
  if (status === "disabled") return "grey-darken-1";
  return "grey";
};

const getDataQuality = (prediction: Prediction) => {
  if (prediction.quality_label) {
    const color =
      prediction.quality_label === "EXCELLENT" ||
      prediction.quality_label === "GOOD"
        ? "success"
        : prediction.quality_label === "FAIR"
          ? "warning"
          : "error";
    return { label: prediction.quality_label, color };
  }

  // Fallback for older models
  const error = prediction.reconstruction_error || 0;
  if (error < 0.15) return { label: "EXCELLENT", color: "success" };
  if (error < 0.25) return { label: "GOOD", color: "success" };
  if (error < 0.4) return { label: "DEVIATED", color: "warning" };
  return { label: "POOR", color: "error" };
};

const getCountdownUnits = (targetDate: string | null) => {
  if (!targetDate) return [];
  const target = moment(targetDate);
  const diff = target.diff(now.value, "seconds");
  if (diff <= 0) return [];

  const parts = getCountdownParts(diff);
  if (!parts) return [];

  const units = [];
  if (parts.months > 0)
    units.push({ label: "MO", val: String(parts.months).padStart(2, "0") });
  if (parts.days > 0 || units.length > 0)
    units.push({ label: "DAYS", val: String(parts.days).padStart(2, "0") });
  units.push({ label: "HRS", val: String(parts.hours).padStart(2, "0") });
  units.push({ label: "MINS", val: String(parts.minutes).padStart(2, "0") });
  units.push({ label: "SECS", val: String(parts.seconds).padStart(2, "0") });

  return units.slice(-4); // Only show last 4 units for better fit
};

const getSyncProgress = (server: ServerPrediction) => {
  const lastTrained = server.last_trained_at;
  const nextTrain = server.next_train_at;

  // If no data has been collected yet, we aren't "READY"
  if (!server.prediction || !server.prediction.total_rows) return 0;

  if (!lastTrained || !nextTrain) return 100;
  const start = moment(lastTrained);
  const end = moment(nextTrain);
  const total = end.diff(start);
  const elapsed = now.value.diff(start);
  const progress = Math.round((elapsed / total) * 100);
  return Math.min(100, Math.max(0, progress));
};

const formatNumber = (val: number | undefined) => {
  if (val === undefined) return "0";
  return new Intl.NumberFormat().format(val);
};

// Global Stats
const globalStats = computed(() => {
  if (servers.value.length === 0) return null;

  const criticalCount = servers.value.filter(
    (s) => s.prediction?.status === "critical",
  ).length;
  const avgConfidence =
    servers.value.reduce(
      (acc, s) => acc + (s.prediction?.confidence_score || 0),
      0,
    ) / servers.value.length;
  const avgAccuracy =
    servers.value.reduce(
      (acc, s) => acc + (s.prediction?.accuracy || 95.0),
      0,
    ) / servers.value.length;
  const anomalousCount = servers.value.filter(
    (s) =>
      s.prediction?.status === "warning" ||
      s.prediction?.status === "insufficient_data",
  ).length;

  return {
    total: servers.value.length,
    critical: criticalCount,
    confidence: Math.round(avgConfidence),
    accuracy: Math.round(avgAccuracy),
    anomalous: anomalousCount,
  };
});

const handleMouseMove = (e: MouseEvent, id: number) => {
  const card = document.getElementById(`card-${id}`);
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  card.style.setProperty("--mouse-x", `${x}px`);
  card.style.setProperty("--mouse-y", `${y}px`);
};

const getPrimaryDriver = (importance: Record<string, any> | undefined) => {
  if (!importance) return null;
  let maxKey = null;
  let maxVal = -1;
  for (const [key, val] of Object.entries(importance)) {
    if (typeof val === "number" && val > maxVal) {
      maxVal = val;
      maxKey = key;
    }
  }
  if (!maxKey || maxVal < 5) return null;
  return { key: maxKey.toUpperCase(), val: Math.round(maxVal) };
};
</script>

<template>
  <div class="ai-insights-container">
    <div
      class="neural-header pa-6 rounded-xl mb-10 d-flex flex-column flex-md-row align-start align-md-center gap-6"
    >
      <div class="d-flex align-center">
        <div class="neural-logo-container mr-6">
          <v-icon size="42" color="primary" class="neural-icon"
            >mdi-brain</v-icon
          >
          <div class="neural-glow"></div>
        </div>
        <div>
          <h1
            class="text-h4 font-weight-black tracking-tighter text-gradient-primary mb-1"
          >
            NEURAL INSIGHTS
            <span class="text-h6 font-weight-light">v2.0</span>
          </h1>
          <div class="d-flex align-center gap-2">
            <div class="live-pulse"></div>
            <span
              class="text-caption font-weight-black opacity-60 tracking-widest text-uppercase"
              >Systems Integrity Protocol Active</span
            >
          </div>
        </div>
      </div>
      <v-spacer class="d-none d-md-block"></v-spacer>
      <div
        class="d-flex align-center justify-space-between w-100 w-md-auto gap-3"
      >
        <v-btn
          @click="fetchPredictions"
          :loading="loading || isRefreshing"
          variant="flat"
          class="neural-btn-primary px-4 px-sm-8 text-none flex-grow-1 flex-md-grow-0"
          rounded="lg"
        >
          <v-icon start class="mr-1 mr-sm-2">mdi-sync-circle</v-icon>
          <span class="d-none d-sm-inline">Run Diagnostic</span>
          <span class="d-inline d-sm-none">Diagnostic</span>
        </v-btn>
      </div>
    </div>

    <!-- OPS HUB (GLOBAL SUMMARY) -->
    <v-row v-if="globalStats && !loading" class="mb-10" dense>
      <v-col
        cols="6"
        sm="4"
        md="2"
        style="flex: 1 1 18%; min-width: 160px"
        v-for="(stat, key) in [
          {
            label: 'TOTAL NODES',
            val: globalStats.total,
            icon: 'mdi-server-network',
            color: 'primary',
            pulse: false,
          },
          {
            label: 'CRITICAL RISKS',
            val: globalStats.critical,
            icon: 'mdi-alert-octagon',
            color: 'error',
            pulse: globalStats.critical > 0,
          },
          {
            label: 'AVG. CONFIDENCE',
            val: globalStats.confidence + '%',
            icon: 'mdi-shield-star',
            color: 'success',
            pulse: false,
          },
          {
            label: 'AVG. ACCURACY',
            val: globalStats.accuracy + '%',
            icon: 'mdi-bullseye-arrow',
            color: 'info',
            pulse: false,
          },
          {
            label: 'NEURAL DRIFT',
            val: globalStats.anomalous,
            icon: 'mdi-leak',
            color: 'warning',
            pulse: false,
          },
        ]"
        :key="key"
        class="pa-2"
      >
        <div
          class="ops-card pa-4 pa-sm-5 rounded-xl border-hover transition-all h-100"
        >
          <div class="d-flex justify-space-between align-start mb-2 mb-sm-4">
            <v-icon :color="stat.color" size="24" class="size-sm-28">{{
              stat.icon
            }}</v-icon>
            <div
              v-if="stat.pulse"
              class="stat-pulse"
              :class="`bg-${stat.color}`"
            ></div>
          </div>
          <div
            class="text-h5 text-sm-h4 font-weight-black mb-1 font-mono"
            :class="`text-${stat.color}`"
          >
            {{ stat.val }}
          </div>
          <div
            class="text-[9px] text-sm-[10px] font-weight-black opacity-40 tracking-widest text-uppercase"
          >
            {{ stat.label }}
          </div>
          <div
            class="ops-card-glow"
            :style="{ backgroundColor: `rgb(var(--v-theme-${stat.color}))` }"
          ></div>
        </div>
      </v-col>
    </v-row>

    <!-- loading state -->
    <v-row v-if="loading">
      <v-col cols="12" md="6" lg="4" v-for="i in 6" :key="i">
        <v-skeleton-loader
          type="card, article"
          class="rounded-xl"
        ></v-skeleton-loader>
      </v-col>
    </v-row>

    <!-- Content -->
    <v-row v-else>
      <v-col
        cols="12"
        md="6"
        lg="4"
        v-for="(server, index) in servers"
        :key="server.id"
        class="neural-card-wrapper"
      >
        <v-card
          class="neural-card animate-in h-100"
          :class="[
            `status-${server.prediction?.status || 'unknown'}`,
            { 'update-glow': highlightedServers[server.id] },
          ]"
          elevation="0"
          @mousemove="handleMouseMove($event, server.id)"
          :id="`card-${server.id}`"
          :style="{ animationDelay: `${index * 150}ms` }"
        >
          <v-card-text class="pa-0 relative z-1">
            <!-- HOLOGRAPHIC HEADER -->
            <div class="pa-4 pa-sm-6 pb-4 pb-sm-4 border-b white-5">
              <div class="d-flex justify-space-between align-start mb-4">
                <div class="flex-grow-1 pr-4" style="min-width: 0">
                  <div class="d-flex align-center mb-2">
                    <span
                      class="text-[10px] font-black tracking-widest text-primary text-uppercase mr-3"
                      >{{ server.name }}</span
                    >
                    <v-chip
                      v-if="server.spec?.os_name"
                      size="x-small"
                      variant="flat"
                      class="neural-os-chip px-2"
                    >
                      {{ server.spec.os_name }}
                    </v-chip>
                  </div>
                  <h2
                    class="text-h5 font-weight-black mb-1 tracking-tight text-truncate d-flex align-center"
                    :title="server.name"
                  >
                    {{ server.ip_address }}
                    <v-chip
                      size="x-small"
                      class="ml-2 text-uppercase font-weight-black"
                      :color="getStatusColor(server.status)"
                      variant="flat"
                      style="font-size: 0.65rem; height: 18px"
                    >
                      {{ server.status }}
                    </v-chip>
                  </h2>
                  <div
                    class="text-caption font-mono opacity-40 d-flex align-center mt-1"
                  >
                    {{ formatDateTime(server.created_at) }}
                  </div>

                  <div
                    v-if="server.last_trained_at"
                    class="text-[9px] font-mono opacity-30 mt-1 d-flex align-center"
                  >
                    <v-icon size="10" class="mr-1">mdi-history</v-icon>
                    LAST TRAINED:
                    {{ formatDateTime(server.last_trained_at) }}
                  </div>
                  <div
                    v-if="server.next_train_at"
                    class="text-[9px] font-mono mt-1 d-flex align-center opacity-30"
                  >
                    <v-icon size="10" class="mr-1">mdi-timer-sand</v-icon>
                    SCHEDULED CALIBRATION:
                    <span class="ml-1">{{
                      formatDateTime(server.next_train_at)
                    }}</span>
                  </div>

                  <!-- NEURAL DIAGNOSTICS HUD -->
                  <div
                    v-if="server.prediction"
                    class="mt-3 d-flex flex-wrap align-center gap-2"
                  >
                    <!-- Unified Metrics Pill -->
                    <div
                      class="diagnostics-hud d-flex align-center rounded-pill py-1 px-2 border"
                      :class="[
                        server.prediction.is_validated
                          ? 'hud-validated'
                          : 'hud-anomaly',
                      ]"
                    >
                      <div class="d-flex align-center pe-2">
                        <div
                          class="status-indicator"
                          :class="[
                            server.prediction.is_validated
                              ? 'status-online'
                              : 'status-alert pulse-opacity',
                          ]"
                        ></div>
                      </div>

                      <v-divider vertical length="12" class="opacity-20 mx-1" />

                      <div class="d-flex align-center gap-2 px-2">
                        <span
                          class="text-[8px] font-black opacity-50 uppercase tracking-widest"
                          >QUAL</span
                        >
                        <span
                          class="text-[10px] font-mono font-bold"
                          :class="`text-${getDataQuality(server.prediction).color}`"
                        >
                          {{ getDataQuality(server.prediction).label }}
                        </span>
                        <v-tooltip
                          activator="parent"
                          location="top"
                          v-if="server.prediction.quality_message"
                        >
                          {{ server.prediction.quality_message }}
                        </v-tooltip>
                      </div>

                      <v-divider vertical length="12" class="opacity-20 mx-1" />

                      <div class="d-flex align-center gap-2 pl-2 pr-1">
                        <span
                          class="text-[8px] font-black opacity-50 uppercase tracking-widest"
                          >TRC</span
                        >
                        <span
                          class="text-[10px] font-mono font-bold opacity-80"
                        >
                          {{
                            server.prediction.reconstruction_error?.toFixed(
                              4,
                            ) || "0.0000"
                          }}
                        </span>
                      </div>
                    </div>

                    <!-- Primary Driver (New) -->
                    <div
                      v-if="
                        getPrimaryDriver(server.prediction.feature_importance)
                      "
                      class="diagnostics-hud d-flex align-center rounded-pill py-1 px-3 border border-primary-20 bg-primary-5"
                    >
                      <v-icon size="10" color="primary" class="mr-2"
                        >mdi-axis-z-arrow</v-icon
                      >
                      <span
                        class="text-[8px] font-black opacity-50 uppercase tracking-widest mr-2"
                        >Driver</span
                      >
                      <span class="text-[10px] font-mono font-bold text-primary"
                        >{{
                          getPrimaryDriver(server.prediction.feature_importance)
                            ?.key
                        }}
                        ({{
                          getPrimaryDriver(server.prediction.feature_importance)
                            ?.val
                        }}%)</span
                      >
                    </div>

                    <!-- Alerts (Compact) -->
                    <div class="d-flex gap-2">
                      <v-chip
                        v-if="!server.prediction.is_validated"
                        size="small"
                        color="error"
                        variant="tonal"
                        class="text-[9px] font-black tracking-widest pulse-opacity alert-chip"
                        style="height: 26px"
                      >
                        <v-icon start size="12" class="mr-1"
                          >mdi-alert-outline</v-icon
                        >
                        ANOMALY
                      </v-chip>
                    </div>
                  </div>

                  <!-- System Insight (New) -->
                  <div
                    v-if="server.prediction?.system_insight"
                    class="mt-3 ai-insight-box pa-3 rounded-lg border border-primary-10 bg-primary-5"
                  >
                    <div
                      class="d-flex align-center text-[9px] font-black opacity-40 uppercase tracking-widest mb-1"
                    >
                      <v-icon size="12" class="mr-1"
                        >mdi-chat-processing</v-icon
                      >
                      Neural Guidance
                    </div>
                    <div class="text-[11px] font-weight-medium opacity-80">
                      {{ server.prediction.system_insight }}
                    </div>
                  </div>
                </div>

                <v-btn
                  icon
                  size="small"
                  variant="tonal"
                  color="primary"
                  :loading="trainingStates[server.id]"
                  @click="trainModel(server)"
                  class="neural-reset-btn"
                >
                  <v-icon size="18">mdi-atom</v-icon>
                </v-btn>
              </div>

              <!-- HARDWARE SPECS (SLEEK) -->
              <div v-if="server.spec" class="d-flex flex-wrap gap-2 mb-2">
                <div
                  v-for="hw in [
                    {
                      label: 'CPU',
                      val: server.spec.cpu_cores,
                      icon: 'mdi-cpu-64-bit',
                    },
                    {
                      label: 'RAM',
                      val: Math.round(server.spec.ram_total_gb || 0) + 'G',
                      icon: 'mdi-memory',
                    },
                    {
                      label: 'DSK',
                      val: Math.round(server.spec.storage_total_gb || 0) + 'G',
                      icon: 'mdi-harddisk',
                    },
                  ]"
                  :key="hw.label"
                  class="hw-badge d-flex align-center px-3 py-1 rounded-lg"
                >
                  <v-icon size="12" class="mr-2 opacity-60">{{
                    hw.icon
                  }}</v-icon>
                  <span class="text-[10px] font-mono font-bold">{{
                    hw.val
                  }}</span>
                </div>
              </div>
            </div>

            <!-- NEURAL RECHARGE ZONE -->
            <div v-if="server.next_train_at" class="px-4 px-sm-6 pb-6">
              <div
                class="neural-recharge-zone pa-4 rounded-xl border border-primary-20 bg-primary-5"
              >
                <div class="d-flex justify-space-between align-center mb-3">
                  <div class="d-flex align-center gap-2">
                    <v-icon size="14" color="primary" class="pulse-opacity"
                      >mdi-brain-sync</v-icon
                    >
                    <span
                      class="text-[10px] font-black tracking-widest text-primary uppercase"
                      >Neural Calibration</span
                    >
                  </div>
                  <v-chip
                    size="x-small"
                    color="primary"
                    variant="flat"
                    class="text-[9px] font-bold"
                  >
                    {{ getSyncProgress(server) }}% READY
                  </v-chip>
                </div>

                <div class="countdown-grid d-flex gap-2">
                  <div
                    v-for="(unit, key) in getCountdownUnits(
                      server.next_train_at,
                    )"
                    :key="key"
                    class="countdown-unit flex-grow-1 text-center pa-2 rounded-lg border"
                  >
                    <div
                      class="text-h6 font-weight-black font-mono leading-none"
                    >
                      {{ unit.val }}
                    </div>
                    <div
                      class="text-[8px] font-black opacity-40 uppercase tracking-tighter"
                    >
                      {{ unit.label }}
                    </div>
                  </div>
                </div>

                <v-progress-linear
                  :model-value="getSyncProgress(server)"
                  height="3"
                  color="primary"
                  rounded
                  class="mt-4 recharge-progress-line"
                ></v-progress-linear>
              </div>
            </div>

            <!-- FORECAST CONTENT -->
            <div class="pa-4 pa-sm-6">
              <div
                v-if="
                  server.prediction &&
                  server.prediction.status !== 'insufficient_data'
                "
              >
                <!-- LONGEVITY HERO -->
                <div
                  class="hero-stats-panel rounded-xl pa-5 mb-6 position-relative overflow-hidden"
                >
                  <div
                    class="d-flex flex-wrap align-center justify-space-between position-relative z-1 gap-4"
                  >
                    <div
                      class="flex-grow-1"
                      style="min-width: 200px; flex: 1 1 200px"
                    >
                      <div
                        class="text-[10px] font-black opacity-30 tracking-widest text-uppercase mb-2"
                      >
                        Longevity Forecast
                      </div>
                      <div
                        class="text-h3 text-sm-h2 font-weight-black font-mono d-flex align-baseline leading-none mb-1"
                      >
                        <template
                          v-if="
                            server.prediction?.total_rows &&
                            server.prediction.total_rows > 0
                          "
                        >
                          <template
                            v-if="server.prediction.predicted_hours >= 9998"
                          >
                            <span class="text-h4 text-sm-h3">OPTIMAL</span>
                            <span
                              class="text-h6 font-weight-light opacity-40 ml-2"
                              >1YR+</span
                            >
                          </template>
                          <template v-else>
                            {{
                              formatHoursHuman(
                                server.prediction.predicted_hours,
                              ).split(" ")[0]
                            }}
                            <span
                              class="text-h6 text-sm-h4 font-weight-light opacity-40 ml-1 ml-sm-2"
                              >{{
                                formatHoursHuman(
                                  server.prediction.predicted_hours,
                                ).split(" ")[1]
                              }}</span
                            >
                          </template>
                        </template>
                        <template v-else>
                          <span class="text-h5 text-sm-h4 opacity-30"
                            >COLLECTING...</span
                          >
                        </template>
                      </div>
                      <div
                        v-if="server.prediction.predicted_date"
                        class="text-[11px] font-mono opacity-40"
                      >
                        UNTIL
                        {{ formatDateTime(server.prediction.predicted_date) }}
                      </div>

                      <div class="d-flex align-center mt-3 opacity-60">
                        <v-icon size="14" class="mr-1"
                          >mdi-account-group-outline</v-icon
                        >
                        <span class="text-[11px] font-mono font-bold">
                          ~{{ server.prediction.predicted_users }} USERS
                          IMPACTED
                        </span>
                      </div>
                    </div>

                    <div
                      class="d-flex align-center justify-center gap-4 pa-3 px-4 rounded-xl mt-4 mt-sm-0 flex-grow-1 flex-sm-grow-0"
                      style="
                        background: rgba(var(--v-theme-surface), 0.25);
                        border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
                        backdrop-filter: blur(8px);
                        min-width: 180px;
                      "
                    >
                      <!-- Model Accuracy Circular Progress -->
                      <div
                        class="d-flex flex-column align-center"
                        style="width: 76px"
                      >
                        <div
                          class="trust-meter-modern mb-2 position-relative rounded-circle pa-1"
                          style="
                            background: radial-gradient(
                              circle at center,
                              rgba(var(--v-theme-info), 0.2) 0%,
                              transparent 70%
                            );
                            border: 1px solid rgba(var(--v-theme-info), 0.1);
                          "
                        >
                          <v-progress-circular
                            :model-value="
                              server.prediction.accuracy !== undefined
                                ? server.prediction.accuracy
                                : 95
                            "
                            color="info"
                            size="48"
                            width="4"
                          >
                            <div class="text-center">
                              <span
                                class="text-[11px] font-black font-mono leading-none text-info"
                                >{{
                                  Math.round(
                                    server.prediction.accuracy !== undefined
                                      ? server.prediction.accuracy
                                      : 95,
                                  )
                                }}%</span
                              >
                            </div>
                          </v-progress-circular>
                        </div>
                        <span
                          class="text-[9px] font-black opacity-50 tracking-widest uppercase text-center"
                          style="line-height: 1"
                          >Accuracy</span
                        >
                      </div>

                      <!-- Neural Trust Circular Progress -->
                      <div
                        class="d-flex flex-column align-center"
                        style="width: 76px"
                      >
                        <div
                          class="trust-meter-modern mb-2 position-relative rounded-circle pa-1"
                          :style="{
                            background: `radial-gradient(circle at center, rgba(var(--v-theme-${getStatusColor(server.prediction.status)}), 0.2) 0%, transparent 70%)`,
                            border: `1px solid rgba(var(--v-theme-${getStatusColor(server.prediction.status)}), 0.1)`,
                          }"
                        >
                          <v-progress-circular
                            :model-value="server.prediction.confidence_score"
                            :color="getStatusColor(server.prediction.status)"
                            size="48"
                            width="4"
                          >
                            <div class="text-center">
                              <span
                                class="text-[11px] font-black font-mono leading-none"
                                :class="`text-${getStatusColor(server.prediction.status)}`"
                                >{{
                                  Math.round(
                                    server.prediction.confidence_score || 0,
                                  )
                                }}%</span
                              >
                            </div>
                          </v-progress-circular>
                        </div>
                        <span
                          class="text-[9px] font-black opacity-50 tracking-widest uppercase text-center"
                          style="line-height: 1"
                          >Trust</span
                        >
                      </div>
                    </div>
                  </div>
                  <div
                    class="mt-2 text-[10px] opacity-40 font-italic text-right"
                  >
                    Trust calibrated on
                    <b>{{
                      formatDaysHuman(server.prediction.based_on_data_days)
                    }}</b>
                    of operational history
                  </div>
                  <div
                    class="panel-accent"
                    :class="`bg-${getStatusColor(server.prediction.status)}`"
                  ></div>
                </div>

                <!-- THE SANITY CHART (AI vs Manual) -->
                <div class="mt-6 mb-4">
                  <div class="d-flex justify-space-between align-end mb-2">
                    <span
                      class="text-[10px] font-black opacity-40 uppercase tracking-widest text-uppercase"
                      >Sanity Comparison</span
                    >
                    <span class="text-[9px] font-mono opacity-30 italic"
                      >AI vs Manual Stress</span
                    >
                  </div>
                  <div class="sanity-comparison-box pa-3 rounded-lg">
                    <!-- AI Forecast Bar -->
                    <div class="mb-3">
                      <div
                        class="d-flex justify-space-between text-[10px] mb-1"
                      >
                        <span class="opacity-60 d-flex align-center">
                          <v-icon size="10" color="primary" class="mr-1"
                            >mdi-brain</v-icon
                          >
                          NEURAL FORECAST
                        </span>
                        <span class="font-black text-primary">{{
                          formatHoursHuman(server.prediction.predicted_hours)
                        }}</span>
                      </div>
                      <div class="sanity-bar-container">
                        <div
                          class="sanity-bar bg-primary"
                          :style="{
                            width:
                              Math.min(
                                100,
                                (server.prediction.predicted_hours /
                                  (server.prediction.sanity_predicted_hours ||
                                    server.prediction.predicted_hours ||
                                    1)) *
                                  50,
                              ) + '%',
                          }"
                        ></div>
                      </div>
                    </div>

                    <!-- Manual/Sanity Bar -->
                    <div>
                      <div
                        class="d-flex justify-space-between text-[10px] mb-1"
                      >
                        <span class="opacity-60 d-flex align-center">
                          <v-icon size="10" color="secondary" class="mr-1"
                            >mdi-calculator</v-icon
                          >
                          STRESS SANITY
                        </span>
                        <span class="font-black text-secondary">{{
                          formatHoursHuman(
                            server.prediction.sanity_predicted_hours || 0,
                          )
                        }}</span>
                      </div>
                      <div class="sanity-bar-container">
                        <div
                          class="sanity-bar bg-secondary"
                          :style="{
                            width:
                              Math.min(
                                100,
                                ((server.prediction.sanity_predicted_hours ||
                                  0) /
                                  (server.prediction.predicted_hours || 1)) *
                                  50,
                              ) + '%',
                          }"
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Training Intelligence Metrics -->
                <div
                  class="mt-4 pa-3 volume-metric d-flex flex-wrap justify-space-between align-center gap-3 mb-6"
                >
                  <div class="flex-grow-1">
                    <div
                      class="text-[9px] opacity-40 font-black tracking-tighter"
                    >
                      TRAINING VOLUME
                    </div>
                    <div class="text-caption font-mono font-weight-black">
                      {{ formatNumber(server.prediction.total_rows) }}
                      <span
                        class="text-[9px] opacity-30 font-weight-regular ml-1"
                        >datapoints</span
                      >
                    </div>
                  </div>
                  <v-divider
                    vertical
                    class="d-none d-sm-block mx-3 opacity-10"
                  />
                  <div class="text-left text-sm-right flex-grow-1">
                    <div
                      class="text-[9px] opacity-40 font-black tracking-tighter uppercase"
                    >
                      Intelligence Horizon
                    </div>
                    <div class="text-[10px] font-mono opacity-60">
                      {{
                        formatDaysHuman(server.prediction.based_on_data_days)
                      }}
                      History
                    </div>
                  </div>
                </div>

                <!-- IMPACT PROFILE (REFINED) -->
                <div v-if="server.prediction.feature_importance" class="mb-6">
                  <div class="d-flex justify-space-between align-center mb-4">
                    <span
                      class="text-[10px] font-black tracking-widest opacity-30 text-uppercase"
                      >Impact Profile</span
                    >
                    <v-icon size="14" class="opacity-30"
                      >mdi-chart-scatter-plot</v-icon
                    >
                  </div>
                  <v-row dense>
                    <template
                      v-for="(val, key) in server.prediction.feature_importance"
                      :key="key"
                    >
                      <v-col v-if="typeof val === 'number'" cols="6" sm="3">
                        <div
                          class="neural-progress-container h-100 pa-2 rounded-lg text-center"
                        >
                          <div class="text-[8px] font-black opacity-40 mb-2">
                            {{ key.toUpperCase() }}
                          </div>
                          <v-progress-linear
                            :model-value="val"
                            height="4"
                            rounded
                            :color="getStatusColor(server.prediction.status)"
                            class="mb-2"
                          ></v-progress-linear>
                          <div class="text-[10px] font-mono font-bold">
                            {{ Math.round(val) }}%
                          </div>
                        </div>
                      </v-col>
                    </template>
                  </v-row>
                </div>

                <!-- RECOMMENDATIONS CHIP LIST -->
                <div v-if="server.prediction.solutions?.length" class="mb-6">
                  <div
                    class="text-[10px] font-black opacity-30 tracking-widest text-uppercase mb-3"
                  >
                    Neural Guidance
                  </div>
                  <div class="d-flex flex-wrap gap-2">
                    <div
                      v-for="(s, i) in server.prediction.solutions.slice(0, 3)"
                      :key="i"
                      class="solution-tag text-[10px] pa-2 rounded-lg d-flex align-center"
                    >
                      <v-icon size="10" class="mr-2" color="primary"
                        >mdi-circle-medium</v-icon
                      >
                      <span class="opacity-80">{{ s }}</span>
                    </div>
                  </div>
                </div>

                <!-- TRAINING DATA STATS -->
                <div class="border-t white-5 pt-4">
                  <div class="d-flex justify-space-between align-center mb-2">
                    <div class="d-flex align-center">
                      <v-icon size="12" class="mr-1 opacity-40"
                        >mdi-database-eye</v-icon
                      >
                      <span
                        class="text-[9px] font-black opacity-30 tracking-widest text-uppercase"
                        >Training Volume</span
                      >
                    </div>
                    <span class="text-[11px] font-mono font-bold"
                      >{{
                        server.prediction.total_rows?.toLocaleString() || 0
                      }}
                      ROWS</span
                    >
                  </div>

                  <div
                    v-if="
                      server.prediction.data_start_date &&
                      server.prediction.data_end_date
                    "
                    class="d-flex justify-space-between align-center"
                  >
                    <div class="d-flex align-center">
                      <v-icon size="12" class="mr-1 opacity-40"
                        >mdi-calendar-range</v-icon
                      >
                      <span
                        class="text-[9px] font-black opacity-30 tracking-widest text-uppercase"
                        >Temporal Scope</span
                      >
                    </div>
                    <span class="text-[10px] font-mono opacity-60">
                      {{ formatDateTime(server.prediction.data_start_date) }}
                      →
                      {{ formatDateTime(server.prediction.data_end_date) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- TRAINING OR INSUFFICIENT DATA -->
              <div
                v-else
                class="pa-10 text-center glass-inset rounded-xl border-dashed"
              >
                <v-icon size="40" color="primary" class="mb-4 opacity-20"
                  >mdi-loading mdi-spin</v-icon
                >
                <div
                  class="text-caption font-black opacity-40 tracking-widest uppercase"
                >
                  {{
                    server.prediction?.status === "training"
                      ? "CALIBRATING NEURAL MODELS"
                      : "ANALYZING NEURAL PATTERNS"
                  }}
                </div>
              </div>
            </div>
          </v-card-text>
          <div class="neural-card-glow"></div>
        </v-card>
      </v-col>

      <v-col cols="12" v-if="servers.length === 0">
        <v-empty-state
          icon="mdi-brain-off"
          title="Establishing Neural Link"
          text="Awaiting initial metric pulse from servers to begin AI baseline analysis."
          class="neural-header rounded-xl py-12"
        ></v-empty-state>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.ai-insights-container {
  max-width: 1600px;
  margin: 0 auto;
  font-family: "Outfit Variable", sans-serif;
  color: rgb(var(--v-theme-on-surface));
  padding-bottom: 100px;
  font-size: 18px;
}

/* --- NEURAL FOUNDATION & TOKENS --- */
.neural-header {
  background: rgba(var(--v-theme-surface), 0.8);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid rgba(var(--v-border-color), 0.1);
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.2);
}

.text-gradient-primary {
  background: linear-gradient(135deg, #00f5ff 0%, #a855f7 100%);
  -webkit-background-clip: text;
  background-clip: text; /* Added for compatibility */
  -webkit-text-fill-color: transparent;
}

.neural-logo-container {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.neural-glow {
  position: absolute;
  width: 60px;
  height: 60px;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.3) 0%,
    transparent 70%
  );
  filter: blur(10px);
  animation: logoPulse 4s infinite ease-in-out;
}

.live-pulse {
  width: 8px;
  height: 8px;
  background: #10b981;
  border-radius: 50%;
  box-shadow: 0 0 10px #10b981;
  animation: pulse 2s infinite;
}

.neural-btn-primary {
  background: linear-gradient(
    135deg,
    rgb(var(--v-theme-primary)) 0%,
    rgb(var(--v-theme-secondary)) 100%
  ) !important;
  color: white !important;
  font-weight: 800;
  letter-spacing: 1px;
  text-transform: uppercase;
  border: 1px solid rgba(255, 255, 255, 0.2);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1) !important;
}

.neural-btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 15px 30px -10px rgba(var(--v-theme-primary), 0.5);
  border-color: rgba(255, 255, 255, 0.4);
}

/* --- OPS HUB --- */
.ops-card {
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--v-border-color), 0.1);
  position: relative;
  overflow: hidden;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
}

.ops-card-glow {
  position: absolute;
  bottom: -40px;
  right: -40px;
  width: 100px;
  height: 100px;
  filter: blur(40px);
  opacity: 0.15;
  pointer-events: none;
  transition: opacity 0.5s ease;
}

.ops-card:hover .ops-card-glow {
  opacity: 0.4;
}

.font-mono {
  font-family: "JetBrains Mono Variable", monospace !important;
}

.stat-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  animation: pulseRotate 2s infinite;
}

/* --- NEURAL CARDS --- */
.neural-card-wrapper {
  perspective: 1000px;
}

.neural-card {
  background: rgba(var(--v-theme-surface), 0.9) !important;
  border: 1px solid rgba(var(--v-border-color), 0.1);
  border-radius: 24px !important;
  overflow: hidden;
  position: relative;
  transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 10px 40px -10px rgba(0, 0, 0, 0.1) !important;
}

.neural-card::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(
    800px circle at var(--mouse-x, 0px) var(--mouse-y, 0px),
    rgba(var(--v-theme-on-surface), 0.04),
    transparent 40%
  );
  pointer-events: none;
}

.neural-card.status-critical {
  border-color: rgba(var(--v-theme-error), 0.4);
  box-shadow: 0 0 30px -10px rgba(var(--v-theme-error), 0.2);
}
.neural-card.status-warning {
  border-color: rgba(var(--v-theme-warning), 0.4);
  box-shadow: 0 0 30px -10px rgba(var(--v-theme-warning), 0.2);
}
.neural-card.status-healthy {
  border-color: rgba(var(--v-theme-success), 0.4);
  box-shadow: 0 0 30px -10px rgba(var(--v-theme-success), 0.2);
}

.neural-card:hover {
  transform: translateY(-8px) rotateX(2deg);
  border-color: rgba(var(--v-theme-primary), 0.5);
  box-shadow: 0 50px 100px -20px rgba(0, 0, 0, 0.6) !important;
}

.hero-stats-panel {
  background: rgba(var(--v-theme-primary), 0.05);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
  backdrop-filter: blur(10px);
}

.impact-badge {
  padding: 4px 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-family: "JetBrains Mono Variable", monospace;
}

/* --- ANIMATIONS --- */
@keyframes logoPulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.3;
  }
  50% {
    transform: scale(1.5);
    opacity: 0.6;
  }
}

@keyframes pulseRotate {
  0% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(var(--v-theme-on-surface), 0.2);
  }
  70% {
    transform: scale(1.2);
    box-shadow: 0 0 0 10px transparent;
  }
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 transparent;
  }
}

@keyframes pulse {
  0% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.4;
    transform: scale(0.8);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

.animate-in {
  opacity: 0;
  animation: slideUpFade 0.8s cubic-bezier(0.23, 1, 0.32, 1) forwards;
}

@keyframes slideUpFade {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Cleanup old styles */
.ai-insights-container :deep(.v-card) {
  transition: all 0.3s ease;
}
.z-1 {
  z-index: 1;
}
.gap-6 {
  gap: 24px;
}
.gap-3 {
  gap: 12px;
}
.gap-2 {
  gap: 8px;
}
.font-black {
  font-weight: 900;
}
.tracking-tighter {
  letter-spacing: -2px;
}
/* --- ADDITIONAL STYLES --- */
.neural-os-chip {
  background: rgba(var(--v-theme-primary), 0.1) !important;
  color: rgb(var(--v-theme-primary)) !important;
  font-weight: 800;
  border: 1px solid rgba(var(--v-theme-primary), 0.2) !important;
}
.impact-badge {
  padding: 4px 12px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  font-family: "JetBrains Mono Variable", monospace;
}

.white-5 {
  border-color: rgba(var(--v-theme-on-surface), 0.05) !important;
}

.hw-badge {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.neural-progress-container {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.solution-tag {
  background: rgba(var(--v-theme-primary), 0.05);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
}

.border-dashed {
  border-style: dashed !important;
}

.panel-accent {
  position: absolute;
  top: 0;
  right: 0;
  width: 150px;
  height: 150px;
  filter: blur(80px);
  opacity: 0.15;
  pointer-events: none;
}

.neural-card-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    600px circle at var(--mouse-x) var(--mouse-y),
    rgba(var(--v-theme-primary), 0.1),
    transparent 50%
  );
  z-index: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.5s;
}

.neural-card:hover .neural-card-glow {
  opacity: 1;
}

.trust-meter-modern {
  filter: drop-shadow(0 0 10px rgba(var(--v-theme-primary), 0.3));
  border-radius: 50%;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.trust-meter-modern:hover {
  transform: scale(1.05);
}

.validation-badge {
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid rgb(var(--v-theme-surface));
  z-index: 2;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.3);
}

.validation-badge.validated {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
}

.validation-badge.unvalidated {
  background: linear-gradient(135deg, #ef4444 0%, #b91c1c 100%);
  animation: badgeAlert 2s infinite;
}

@keyframes badgeAlert {
  0%,
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(255, 82, 82, 0);
  }
}

.update-glow {
  animation: update-flash 5s ease-out;
}

@keyframes update-flash {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0.7);
    border-color: rgb(var(--v-theme-primary));
    transform: scale(1.02);
  }
  10% {
    box-shadow: 0 0 30px 10px rgba(var(--v-theme-primary), 0.4);
    transform: scale(1.02);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-primary), 0);
    transform: scale(1);
  }
}

.neural-snackbar {
  /* backdrop-filter: blur(10px); */
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}
.pulse-opacity {
  animation: pulse-opacity 2s infinite ease-in-out;
}

@keyframes pulse-opacity {
  0% {
    opacity: 0.3;
  }
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0.3;
  }
}

/* DIAGNOSTICS HUD */
.diagnostics-hud {
  backdrop-filter: blur(12px);
  background: rgba(var(--v-theme-surface), 0.6) !important;
  border-color: rgba(var(--v-theme-on-surface), 0.08) !important;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 15px -5px rgba(0, 0, 0, 0.1);
}

.diagnostics-hud.hud-validated {
  border-color: rgba(var(--v-theme-primary), 0.2) !important;
  background: rgba(var(--v-theme-primary), 0.05) !important;
}

.diagnostics-hud.hud-anomaly {
  border-color: rgba(var(--v-theme-error), 0.3) !important;
  background: rgba(var(--v-theme-error), 0.05) !important;
}

.status-indicator {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  transition: all 0.3s ease;
}

.status-indicator.status-online {
  background-color: rgb(var(--v-theme-success));
  box-shadow: 0 0 10px rgba(var(--v-theme-success), 0.5);
}

.status-indicator.status-alert {
  background-color: rgb(var(--v-theme-error));
  box-shadow: 0 0 10px rgba(var(--v-theme-error), 0.5);
}

.alert-chip {
  border: 1px solid rgba(var(--v-theme-error), 0.3) !important;
}

.sanity-bar-container {
  height: 6px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 3px;
  overflow: hidden;
  position: relative;
}

.sanity-bar {
  height: 100%;
  border-radius: 3px;
  transition: width 1.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.neural-trust-gauge {
  background: radial-gradient(
    circle at center,
    rgba(var(--v-theme-primary), 0.1) 0%,
    transparent 70%
  );
}

.volume-metric {
  background: rgba(var(--v-theme-surface), 0.5);
  border-radius: 4px;
  border-left: 2px solid rgba(var(--v-theme-primary), 0.3);
}

.sanity-comparison-box {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

/* --- NEURAL RECHARGE --- */
.neural-recharge-zone {
  border-style: dashed !important;
  background: rgba(var(--v-theme-primary), 0.02) !important;
  transition: all 0.3s ease;
}

.neural-recharge-zone:hover {
  background: rgba(var(--v-theme-primary), 0.05) !important;
  border-color: rgba(var(--v-theme-primary), 0.4) !important;
}

.countdown-unit {
  background: rgba(var(--v-theme-surface), 0.8);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  min-width: 45px;
}

.recharge-progress-line {
  box-shadow: 0 0 10px rgba(var(--v-theme-primary), 0.2);
}

.border-primary-20 {
  border-color: rgba(var(--v-theme-primary), 0.2) !important;
}

.bg-primary-5 {
  background-color: rgba(var(--v-theme-primary), 0.05) !important;
}

.ai-insight-box {
  background: rgba(var(--v-theme-primary), 0.04);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
}
</style>

<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { useDisplay } from "vuetify";
import axios from "@utils/axios";
import {
  formatHoursHuman,
  formatDateTime,
  getCountdownParts,
} from "@utils/format";
import { useSocket } from "@composables/useSocket";
import moment from "moment";

import type { ServerPrediction, Prediction } from "@types";

const display = useDisplay();
const snackbarLocation = computed(() =>
  display.xs.value ? "bottom" : "bottom end",
);

const loading = ref(true);
const isRefreshing = ref(false);
const servers = ref<ServerPrediction[]>([]);
const trainingStates = ref<Record<number, boolean>>({});
const highlightedServers = ref<Record<number, boolean>>({});
const now = ref(moment());

const notification = ref({
  show: false,
  message: "",
  color: "success",
});

const { on, connect } = useSocket();

const fetchPredictions = async (isBackgroundRefresh = false) => {
  if (!isBackgroundRefresh) {
    loading.value = true;
  } else {
    isRefreshing.value = true;
  }

  try {
    const { data } = await axios.get("/devices/ai-predictions");
    servers.value = data;
  } catch (error) {
  } finally {
    loading.value = false;
    isRefreshing.value = false;
  }
};

const trainModel = async (server: ServerPrediction) => {
  trainingStates.value[server.id] = true;
  try {
    const { data } = await axios.post(`/devices/${server.id}/train`);
    if (data.success) {
      // Update the prediction in the list
      const index = servers.value.findIndex((s) => s.id === server.id);
      if (index !== -1) {
        if (data.prediction !== undefined)
          servers.value[index].prediction = data.prediction;
        if (data.last_trained_at !== undefined)
          servers.value[index].last_trained_at = data.last_trained_at;
        if (data.next_train_at !== undefined)
          servers.value[index].next_train_at = data.next_train_at;

        // Sync other fields if returned
        if (data.name !== undefined) servers.value[index].name = data.name;
        if (data.status !== undefined)
          servers.value[index].status = data.status;
        if (data.ip_address !== undefined)
          servers.value[index].ip_address = data.ip_address;
        if (data.device_group !== undefined)
          servers.value[index].device_group = data.device_group;
        if (data.spec !== undefined) servers.value[index].spec = data.spec;
        if (data.metrics !== undefined)
          servers.value[index].metrics = data.metrics;

        // Trigger highlight animation
        highlightedServers.value[server.id] = true;
        setTimeout(() => {
          highlightedServers.value[server.id] = false;
        }, 5000);
      }
    }
  } catch (error) {
  } finally {
    trainingStates.value[server.id] = false;
  }
};

onMounted(() => {
  fetchPredictions();
  connect();
  on("ai_insights.updated", (event: any) => {
    // If we have rich data, update in-place for a "WoW" effect
    if (event.device_id) {
      const index = servers.value.findIndex((s) => s.id === event.device_id);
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
        if (event.device_group !== undefined)
          servers.value[index].device_group = event.device_group;
        if (event.spec !== undefined) servers.value[index].spec = event.spec;
        // Trigger highlight animation
        highlightedServers.value[event.device_id] = true;
        setTimeout(() => {
          highlightedServers.value[event.device_id] = false;
        }, 5000);

        if (!trainingStates.value[event.device_id]) {
          notification.value = {
            show: true,
            message: `AI Model for ${
              event.name || servers.value[index].name || "Device"
            } freshly calibrated`,
            color: "primary",
          };
        }
        return;
      }
    }

    // Fallback: Refresh predictions in the background seamlessly when new data arrives
    fetchPredictions(true);
  });

  // Update clock every second for countdowns
  setInterval(() => {
    now.value = moment();
  }, 1000);
});

const getStatusColor = (status: string | undefined) => {
  if (status === "critical") return "error";
  if (status === "warning") return "warning";
  if (status === "healthy") return "success";
  if (status === "insufficient_data") return "blue-grey";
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
  if (error < 0.1) return { label: "EXCELLENT", color: "success" };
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

const getSyncProgress = (
  lastTrained: string | null,
  nextTrain: string | null,
) => {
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
  const anomalousCount = servers.value.filter(
    (s) =>
      s.prediction?.status === "warning" ||
      s.prediction?.status === "insufficient_data",
  ).length;

  return {
    total: servers.value.length,
    critical: criticalCount,
    confidence: Math.round(avgConfidence),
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
</script>

<template>
  <v-container fluid class="ai-page-wrap pa-3 pa-sm-4 pa-md-6">
    <div class="ai-insights-container">
      <header
        class="neural-header pa-4 pa-sm-6 rounded-xl mb-6 mb-md-10 d-flex flex-column flex-lg-row align-stretch align-lg-center"
      >
        <div class="d-flex align-start align-sm-center flex-grow-1 min-w-0">
          <div class="neural-logo-container mr-4 mr-sm-6 flex-shrink-0">
            <v-icon
              :size="display.xs.value ? 36 : 42"
              color="primary"
              class="neural-icon"
              >mdi-brain</v-icon
            >
            <div class="neural-glow" aria-hidden="true"></div>
          </div>
          <div class="min-w-0">
            <h1
              class="font-weight-black tracking-tight text-gradient-primary mb-1 title-responsive"
            >
              <span class="title-main">Neural insights</span>
              <span class="title-version text-medium-emphasis font-weight-light"
                >v2</span
              >
            </h1>
            <div class="d-flex align-center gap-2 flex-wrap">
              <div class="live-pulse" aria-hidden="true"></div>
              <span
                class="text-caption text-sm-body-2 font-weight-bold opacity-70 subtitle-tracked"
              >
                Live model calibration · anomaly watch
              </span>
            </div>
          </div>
        </div>
        <div
          class="d-flex align-stretch align-sm-center justify-lg-end flex-shrink-0"
        >
          <v-btn
            @click="fetchPredictions"
            :loading="loading || isRefreshing"
            variant="flat"
            class="neural-btn-primary text-none flex-grow-1 flex-sm-grow-0"
            :size="display.xs.value ? 'large' : 'default'"
            min-height="48"
            rounded="lg"
            :block="display.xs.value"
          >
            <v-icon start>mdi-sync-circle</v-icon>
            <span class="d-none d-sm-inline">Run diagnostic</span>
            <span class="d-sm-none">Refresh</span>
          </v-btn>
        </div>
      </header>

    <!-- OPS HUB (GLOBAL SUMMARY) -->
    <v-row v-if="globalStats && !loading" class="mb-6 mb-md-10 stats-row" justify="center" dense>
      <v-col
        cols="12"
        sm="6"
        lg="3"
        v-for="(stat, key) in [
          {
            label: 'TOTAL NODES',
            val: globalStats.total,
            icon: 'mdi-server-network',
            color: 'primary',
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
          },
          {
            label: 'NEURAL DRIFT',
            val: globalStats.anomalous,
            icon: 'mdi-leak',
            color: 'warning',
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
    <v-row v-if="loading" class="gutter-tight" dense>
      <v-col cols="12" sm="6" lg="4" v-for="i in 6" :key="i">
        <v-skeleton-loader
          type="card, article"
          class="rounded-xl"
        ></v-skeleton-loader>
      </v-col>
    </v-row>

    <!-- Content -->
    <v-row v-else class="gutter-tight" dense>
      <v-col
        cols="12"
        md="6"
        xl="4"
        v-for="(server, index) in servers"
        :key="server.id"
        class="neural-card-wrapper pa-1 pa-sm-2"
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
            <div class="pa-3 pa-sm-6 pb-3 pb-sm-4 border-b white-5">
              <div
                class="d-flex flex-column flex-sm-row justify-space-between align-stretch align-sm-start gap-3 mb-3 mb-sm-4"
              >
                <div class="flex-grow-1 pr-sm-4 min-w-0 order-2 order-sm-1">
                  <div class="d-flex align-center flex-wrap mb-2 gap-2">
                    <span
                      class="text-[10px] font-black tracking-widest text-primary text-uppercase"
                      >{{ server.device_group }}</span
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
                    class="text-subtitle-1 text-sm-h5 font-weight-black mb-1 tracking-tight server-title-wrap"
                    :title="`${server.ip_address} (${server.connection_type})`"
                  >
                    <span class="d-block text-truncate-sm-none">{{
                      server.ip_address
                    }}</span>
                    <span
                      class="text-medium-emphasis font-weight-medium text-body-2"
                    >
                      ({{ server.connection_type }})
                    </span>
                  </h2>
                  <div
                    class="text-caption font-mono opacity-40 d-flex align-center mt-1"
                  >
                    {{ formatDateTime(server.created_at) }}
                  </div>
                  <div
                    class="text-caption font-mono opacity-40 d-flex align-start mt-1 min-w-0"
                  >
                    <v-icon size="12" class="mr-1 mt-0 flex-shrink-0"
                      >mdi-nas</v-icon
                    >
                    <span class="text-wrap break-word">{{ server.name }}</span>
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
                          >Health Quality</span
                        >
                        <span
                          class="text-[10px] font-mono font-bold"
                          :class="`text-${getDataQuality(server.prediction).color}`"
                        >
                          {{ server.prediction.confidence_label || getDataQuality(server.prediction).label }}
                        </span>
                        <v-tooltip
                          activator="parent"
                          location="top"
                        >
                          {{ server.prediction.quality_message || 'System health assessment based on behavior patterns' }}
                        </v-tooltip>
                      </div>

                      <v-divider vertical length="12" class="opacity-20 mx-1" />

                      <div class="d-flex align-center gap-2 pl-2 pr-1">
                        <span
                          class="text-[8px] font-black opacity-50 uppercase tracking-widest"
                          >Trust Score</span
                        >
                        <span
                          class="text-[10px] font-mono font-bold opacity-80"
                        >
                          {{
                             server.prediction.anomaly_score !== undefined 
                              ? (server.prediction.anomaly_score * 10).toFixed(2)
                              : server.prediction.reconstruction_error?.toFixed(4) || "0.0000"
                          }}
                        </span>
                        <v-tooltip activator="parent" location="top">
                          Anomaly intensity score. Higher values indicate unusual behavior.
                        </v-tooltip>
                      </div>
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

                      <v-chip
                        v-if="server.prediction.trigger_heavy_logging"
                        size="small"
                        color="error"
                        variant="flat"
                        class="text-[9px] font-black tracking-widest pulse-opacity"
                        style="height: 26px"
                      >
                        <v-icon start size="12" class="mr-1">mdi-radar</v-icon>
                        INSTAB
                        <v-tooltip activator="parent" location="top"
                          >Instability detected: Deep log active</v-tooltip
                        >
                      </v-chip>
                    </div>
                  </div>
                </div>

                <div
                  class="d-flex justify-end justify-sm-start flex-shrink-0 order-1 order-sm-2"
                >
                  <v-btn
                    icon
                    :size="display.xs.value ? 'default' : 'small'"
                    variant="tonal"
                    color="primary"
                    :loading="trainingStates[server.id]"
                    @click="trainModel(server)"
                    class="neural-reset-btn"
                    aria-label="Train or calibrate model for this device"
                  >
                    <v-icon :size="display.xs.value ? 22 : 18">mdi-atom</v-icon>
                  </v-btn>
                </div>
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
                <div
                  class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-2 gap-sm-0 mb-3"
                >
                  <div class="d-flex align-center gap-2 min-w-0">
                    <v-icon size="14" color="primary" class="pulse-opacity"
                      >mdi-brain-sync</v-icon
                    >
                    <span
                      class="text-[10px] font-black tracking-widest text-primary uppercase"
                      >Neural Calibration</span
                    >
                    <v-tooltip activator="parent" location="top">
                      Model is still learning behavior patterns from historical data.
                    </v-tooltip>
                  </div>
                  <v-chip
                    size="x-small"
                    color="primary"
                    variant="flat"
                    class="text-[9px] font-bold flex-shrink-0"
                  >
                    {{
                      getSyncProgress(
                        server.last_trained_at,
                        server.next_train_at,
                      )
                    }}% READY
                  </v-chip>
                </div>

                <div class="countdown-grid">
                  <div
                    v-for="(unit, key) in getCountdownUnits(
                      server.next_train_at,
                    )"
                    :key="key"
                    class="countdown-unit text-center pa-2 rounded-lg border"
                  >
                    <div
                      class="text-h6 text-sm-h5 font-weight-black font-mono leading-none countdown-value"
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
                  :model-value="
                    getSyncProgress(
                      server.last_trained_at,
                      server.next_train_at,
                    )
                  "
                  height="3"
                  color="primary"
                  rounded
                  class="mt-4 recharge-progress-line"
                ></v-progress-linear>
              </div>
            </div>

            <!-- FORECAST CONTENT -->
            <div class="pa-3 pa-sm-6">
              <div
                v-if="
                  server.prediction &&
                  server.prediction.status !== 'insufficient_data'
                "
              >
                <!-- LONGEVITY HERO -->
                <div
                  class="hero-stats-panel rounded-xl pa-4 pa-sm-5 mb-6 position-relative overflow-hidden"
                >
                  <div
                    class="hero-stats-inner d-flex flex-column flex-md-row align-center align-md-stretch justify-space-between position-relative z-1 gap-5 gap-md-4"
                  >
                    <div
                      class="flex-grow-1 text-center text-md-start w-100 order-2 order-md-1"
                      style="min-width: 0"
                    >
                      <div
                        class="text-[10px] font-black opacity-30 tracking-widest text-uppercase mb-2"
                      >
                        Longevity Forecast
                      </div>
                      <div
                        class="longevity-hero-value font-weight-black font-mono d-flex flex-wrap align-baseline justify-center justify-md-start leading-none mb-1"
                      >
                        {{
                          formatHoursHuman(
                            server.prediction.predicted_hours,
                          ).split(" ")[0]
                        }}
                        <span
                          class="longevity-hero-unit font-weight-light opacity-40 ms-1 ms-sm-2"
                          >{{
                            formatHoursHuman(
                              server.prediction.predicted_hours,
                            ).split(" ")[1]
                          }}</span
                        >
                      </div>
                      <div
                        v-if="server.prediction.predicted_date"
                        class="text-[11px] font-mono opacity-40 text-wrap"
                      >
                        UNTIL
                        {{ formatDateTime(server.prediction.predicted_date) }}
                      </div>

                      <div
                        class="d-flex align-center justify-center justify-md-start mt-3 opacity-60"
                      >
                        <v-icon size="14" class="mr-1"
                          >mdi-account-group-outline</v-icon
                        >
                        <span
                          class="text-[11px] font-mono font-bold text-wrap"
                        >
                          ~{{ server.prediction.predicted_users }} users
                          impacted
                        </span>
                      </div>
                    </div>

                    <div
                      class="text-center text-md-end d-flex flex-column align-center align-md-end flex-shrink-0 order-1 order-md-2"
                    >
                      <div
                        class="trust-meter-modern mb-2 position-relative neural-trust-gauge rounded-circle pa-1"
                      >
                        <v-progress-circular
                          :model-value="server.prediction.confidence_score"
                          :color="getStatusColor(server.prediction.status)"
                          :size="display.xs.value ? 88 : 72"
                          width="6"
                        >
                          <div class="text-center">
                            <span
                              class="text-h6 font-black font-mono leading-none"
                              >{{
                                Math.round(
                                  server.prediction.confidence_score || 0,
                                )
                              }}%</span
                            >
                          </div>
                        </v-progress-circular>
                        <v-tooltip activator="parent" location="top">
                          <div class="text-caption font-weight-bold mb-1">Confidence: {{ server.prediction.confidence_label }}</div>
                          <ul class="pa-0 ma-0 list-none text-[10px]">
                            <li v-for="(reason, i) in server.prediction.reasons" :key="i" class="mb-1">
                              • {{ reason }}
                            </li>
                          </ul>
                        </v-tooltip>
                      </div>
                      <span
                        class="text-[9px] font-black opacity-40 tracking-widest uppercase"
                        >Neural Trust</span
                      >
                    </div>
                  </div>
                  <!-- RECURRING ISSUE ACCENT -->
                  <div
                    v-if="server.prediction.is_recurring"
                    class="mt-3 d-flex align-center gap-2 px-3 py-1 bg-error-lighten-5 rounded-pill border-error-lighten-4 border"
                  >
                    <v-icon size="14" color="error">mdi-cached</v-icon>
                    <span class="text-[10px] font-black text-error uppercase tracking-tighter">Recurring Issue Detected (3x this week)</span>
                  </div>

                  <!-- ANOMALY FORECAST ACCENT -->
                  <div
                    v-if="server.prediction.forecast_anomaly_minutes !== null && server.prediction.forecast_anomaly_minutes !== undefined && server.prediction.forecast_anomaly_minutes <= 60"
                    class="mt-3 d-flex align-center gap-2 px-3 py-1 bg-warning-lighten-5 rounded-pill border-warning-lighten-4 border"
                  >
                    <v-icon size="14" color="warning" class="pulse-opacity">mdi-clock-alert-outline</v-icon>
                    <span class="text-[10px] font-black text-warning uppercase tracking-tighter">
                      Expected anomaly in {{ server.prediction.forecast_anomaly_minutes === 0 ? 'any second' : server.prediction.forecast_anomaly_minutes + ' minutes' }}
                    </span>
                  </div>
                  <div
                    class="mt-3 text-[10px] opacity-40 font-italic text-center text-md-end"
                  >
                    Trust calibrated on
                    <b>{{ server.prediction.based_on_data_days }} days</b> of
                    operational history
                  </div>
                  <div
                    class="panel-accent"
                    :class="`bg-${getStatusColor(server.prediction.status)}`"
                  ></div>
                </div>

                <!-- THE SANITY CHART (AI vs Manual) -->
                <div class="mt-6 mb-4">
                  <div
                    class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-end gap-1 mb-2"
                  >
                    <span
                      class="text-[10px] font-black opacity-40 uppercase tracking-widest"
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
                      {{ server.prediction.based_on_data_days }} Days History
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
                    <div v-if="server.prediction.feature_importance?.top_cause" class="d-flex align-center">
                      <v-icon size="12" color="primary" class="mr-1">mdi-target-variant</v-icon>
                      <span class="text-[10px] font-black text-primary uppercase">
                        Root Cause: {{ server.prediction.feature_importance.top_cause }}
                        ({{ Math.round(server.prediction.feature_importance.cause_confidence || 0) }}%)
                      </span>
                    </div>
                    <v-icon v-else size="14" class="opacity-30"
                      >mdi-chart-scatter-plot</v-icon
                    >
                  </div>
                  <v-row dense>
                    <template
                      v-for="(val, key) in server.prediction.feature_importance"
                      :key="key"
                    >
                      <v-col
                        v-if="typeof val === 'number'"
                        cols="12"
                        sm="6"
                        md="3"
                      >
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
                    Neural Solutions
                  </div>
                  <div class="d-flex flex-column gap-2">
                    <v-btn
                      v-for="(s, i) in server.prediction.solutions"
                      :key="i"
                      variant="tonal"
                      size="small"
                      class="text-none justify-start px-3 neural-action-btn"
                      rounded="lg"
                      block
                      :color="s.action === 'investigate' ? 'secondary' : 'primary'"
                    >
                      <template v-slot:prepend>
                        <v-icon size="16">
                          {{ 
                            s.action === 'kill_process' ? 'mdi-skull-crossbones' : 
                            s.action === 'scale_ram' ? 'mdi-memory-plus' :
                            s.action === 'forensics' ? 'mdi-magnify-expand' : 'mdi-information-outline' 
                          }}
                        </v-icon>
                      </template>
                      <div class="text-left w-100">
                        <div class="text-[10px] font-black">{{ s.title }}</div>
                        <div v-if="s.meta" class="text-[9px] opacity-60">Action: {{ s.action.replace('_', ' ') }}</div>
                      </div>
                      <v-icon end size="14" class="ml-auto">mdi-chevron-right</v-icon>
                    </v-btn>
                  </div>
                </div>

                <!-- TRAINING DATA STATS -->
                <div class="border-t white-5 pt-4">
                  <div
                    class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-1 mb-2"
                  >
                    <div class="d-flex align-center min-w-0">
                      <v-icon size="12" class="mr-1 opacity-40 flex-shrink-0"
                        >mdi-database-eye</v-icon
                      >
                      <span
                        class="text-[9px] font-black opacity-30 tracking-widest text-uppercase"
                        >Training Volume</span
                      >
                    </div>
                    <span
                      class="text-[11px] font-mono font-bold flex-shrink-0"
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
                    class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-2"
                  >
                    <div class="d-flex align-center min-w-0">
                      <v-icon size="12" class="mr-1 opacity-40 flex-shrink-0"
                        >mdi-calendar-range</v-icon
                      >
                      <span
                        class="text-[9px] font-black opacity-30 tracking-widest text-uppercase"
                        >Temporal Scope</span
                      >
                    </div>
                    <span
                      class="text-[10px] font-mono opacity-60 text-wrap text-sm-end"
                    >
                      {{ formatDateTime(server.prediction.data_start_date) }}
                      →
                      {{ formatDateTime(server.prediction.data_end_date) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- INSUFFICIENT DATA -->
              <div
                v-else
                class="pa-6 pa-sm-10 text-center glass-inset rounded-xl border-dashed"
              >
                <v-progress-circular
                  indeterminate
                  color="primary"
                  size="48"
                  width="3"
                  class="mb-4"
                />
                <div class="text-caption font-black opacity-40 tracking-widest">
                  ANALYZING NEURAL PATTERNS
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
    <v-snackbar
      v-model="notification.show"
      :color="notification.color"
      timeout="4000"
      :location="snackbarLocation"
      variant="flat"
      class="neural-snackbar"
    >
      <div class="d-flex align-center">
        <v-icon start class="mr-2">mdi-brain-check</v-icon>
        <span class="font-weight-bold">{{ notification.message }}</span>
      </div>
      <template v-slot:actions>
        <v-btn
          variant="text"
          icon="mdi-close"
          @click="notification.show = false"
        ></v-btn>
      </template>
    </v-snackbar>
    </div>
  </v-container>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700;800&family=Outfit:wght@300;400;700;900&display=swap");

.ai-page-wrap {
  overflow-x: clip;
  max-width: 100vw;
}

.ai-insights-container {
  max-width: 1600px;
  margin: 0 auto;
  font-family: "Outfit", sans-serif;
  color: rgb(var(--v-theme-on-surface));
  padding-bottom: clamp(3rem, 12vw, 100px);
  font-size: clamp(14px, 2.8vw, 17px);
}

.title-responsive {
  font-size: clamp(1.35rem, 5vw, 2rem);
  line-height: 1.15;
}

.title-main {
  text-transform: capitalize;
}

.title-version {
  font-size: 0.55em;
  margin-left: 0.35em;
  vertical-align: super;
}

.subtitle-tracked {
  letter-spacing: 0.04em;
  line-height: 1.3;
}

@media (min-width: 600px) {
  .subtitle-tracked {
    letter-spacing: 0.08em;
  }
}

.longevity-hero-value {
  font-size: clamp(1.75rem, 8vw, 2.75rem);
}

.longevity-hero-unit {
  font-size: clamp(1rem, 4.5vw, 1.5rem);
}

.server-title-wrap {
  word-break: break-word;
}

.break-word {
  overflow-wrap: anywhere;
  word-break: break-word;
}

@media (min-width: 600px) {
  .text-truncate-sm-none {
    white-space: normal;
  }
}

.gutter-tight {
  margin-inline: -4px;
}

@media (min-width: 600px) {
  .gutter-tight {
    margin-inline: -8px;
  }
}

/* --- NEURAL FOUNDATION & TOKENS --- */
.neural-header {
  background: rgba(var(--v-theme-surface), 0.8);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid rgba(var(--v-border-color), 0.1);
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.2);
  gap: clamp(12px, 2.5vw, 24px);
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
  font-family: "JetBrains Mono", monospace !important;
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

@media (hover: hover) and (pointer: fine) {
  .neural-card:hover {
    transform: translateY(-8px) rotateX(2deg);
    border-color: rgba(var(--v-theme-primary), 0.5);
    box-shadow: 0 50px 100px -20px rgba(0, 0, 0, 0.6) !important;
  }
}

@media (max-width: 599px) {
  .neural-card:active {
    transform: scale(0.995);
  }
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
  font-family: "JetBrains Mono", monospace;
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
.gap-4 {
  gap: 16px;
}
.gap-5 {
  gap: 20px;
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
  font-family: "JetBrains Mono", monospace;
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
  max-width: 100%;
  flex-wrap: wrap;
  row-gap: 4px;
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

.countdown-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(3.25rem, 1fr));
  gap: 0.5rem;
  width: 100%;
}

@media (min-width: 400px) {
  .countdown-grid {
    grid-template-columns: repeat(auto-fit, minmax(3.75rem, 1fr));
  }
}

.countdown-unit {
  background: rgba(var(--v-theme-surface), 0.8);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  min-width: 0;
}

.countdown-value {
  font-size: clamp(1rem, 4vw, 1.35rem);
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

.neural-action-btn {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid rgba(var(--v-theme-primary), 0.1) !important;
}

.neural-action-btn:hover {
  transform: translateX(4px);
  background: rgba(var(--v-theme-primary), 0.1) !important;
  border-color: rgba(var(--v-theme-primary), 0.4) !important;
}
</style>

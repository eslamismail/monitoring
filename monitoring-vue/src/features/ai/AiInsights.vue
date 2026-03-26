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
</script>

<template>
  <v-container fluid class="ai-page-wrap pa-4 pa-md-6">
    <div class="ai-insights-container">

      <!-- PAGE HEADER -->
      <div class="page-header pa-6 pa-sm-8 rounded-xl mb-8 mb-md-10 d-flex flex-column flex-sm-row align-stretch align-sm-center justify-space-between gap-6">
        <div class="d-flex align-center gap-4">
          <div class="header-icon-wrap rounded-xl d-flex align-center justify-center flex-shrink-0">
            <v-icon size="24" color="primary">mdi-brain</v-icon>
          </div>
          <div>
            <h1 class="text-h5 text-sm-h4 font-weight-bold mb-0">
              AI Predictions
            </h1>
            <div class="d-flex align-center gap-3 mt-2">
              <span class="live-dot" aria-hidden="true"></span>
              <span class="text-caption text-medium-emphasis">
                Predictive monitoring · anomaly detection
              </span>
            </div>
          </div>
        </div>
        <v-btn
          @click="fetchPredictions"
          :loading="loading || isRefreshing"
          variant="tonal"
          color="primary"
          class="text-none flex-shrink-0"
          prepend-icon="mdi-refresh"
          rounded="lg"
          :block="display.xs.value"
        >
          Run Diagnostic
        </v-btn>
      </div>

      <!-- KPI STATS -->
      <v-row v-if="globalStats && !loading" class="mb-6 mb-md-8" dense>
        <v-col
          cols="6"
          sm="6"
          lg="3"
          v-for="(stat, key) in [
            {
              label: 'Total Nodes',
              val: globalStats.total,
              icon: 'mdi-server-network',
              color: 'primary',
            },
            {
              label: 'Critical Risks',
              val: globalStats.critical,
              icon: 'mdi-alert-octagon',
              color: 'error',
              pulse: globalStats.critical > 0,
            },
            {
              label: 'Avg. Confidence',
              val: globalStats.confidence + '%',
              icon: 'mdi-shield-check',
              color: 'success',
            },
            {
              label: 'Anomalous Nodes',
              val: globalStats.anomalous,
              icon: 'mdi-pulse',
              color: 'warning',
            },
          ]"
          :key="key"
          class="pa-3"
        >
          <div class="kpi-card pa-5 pa-sm-6 rounded-xl h-100" :class="`kpi-${stat.color}`">
            <div class="d-flex align-start justify-space-between mb-3">
              <v-icon :color="stat.color" size="20">{{ stat.icon }}</v-icon>
              <div v-if="stat.pulse" class="kpi-pulse" :class="`bg-${stat.color}`"></div>
            </div>
            <div class="text-h5 text-sm-h4 font-weight-bold font-mono mb-1" :class="`text-${stat.color}`">
              {{ stat.val }}
            </div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              {{ stat.label }}
            </div>
          </div>
        </v-col>
      </v-row>

      <!-- LOADING STATE -->
      <v-row v-if="loading" dense>
        <v-col cols="12" sm="6" lg="4" v-for="i in 6" :key="i">
          <v-skeleton-loader type="card, article" class="rounded-xl"></v-skeleton-loader>
        </v-col>
      </v-row>

      <!-- SERVER CARDS -->
      <v-row v-else dense>
        <v-col
          cols="12"
          md="6"
          xl="4"
          v-for="(server, index) in servers"
          :key="server.id"
          class="pa-2"
        >
          <v-card
            class="server-card animate-in h-100"
            :class="[
              `status-${server.prediction?.status || 'unknown'}`,
              { 'card-updated': highlightedServers[server.id] },
            ]"
            elevation="0"
            :style="{ animationDelay: `${index * 80}ms` }"
          >
            <v-card-text class="pa-0">

              <!-- CARD HEADER -->
              <div class="pa-4 pa-sm-5 section-divider">
                <div class="d-flex justify-space-between align-start gap-3 mb-3">
                  <div class="flex-grow-1 min-w-0">
                    <!-- Status + badges row -->
                    <div class="d-flex align-center flex-wrap gap-2 mb-2">
                      <v-chip
                        :color="getStatusColor(server.prediction?.status)"
                        size="x-small"
                        variant="flat"
                        class="font-weight-bold text-uppercase px-2"
                        style="letter-spacing: 0.05em"
                      >
                        {{ server.prediction?.status?.replace('_', ' ') || 'Unknown' }}
                      </v-chip>
                      <span class="text-caption text-medium-emphasis">
                        {{ server.device_group }}
                      </span>
                      <v-chip
                        v-if="server.spec?.os_name"
                        size="x-small"
                        variant="tonal"
                        color="primary"
                      >
                        {{ server.spec.os_name }}
                      </v-chip>
                    </div>

                    <!-- IP / connection -->
                    <h2
                      class="text-body-1 font-weight-bold mb-1 font-mono"
                      :title="`${server.ip_address} (${server.connection_type})`"
                    >
                      {{ server.ip_address }}
                      <span class="text-caption text-medium-emphasis font-weight-regular font-sans">
                        · {{ server.connection_type }}
                      </span>
                    </h2>

                    <div class="d-flex align-center gap-2 text-caption text-medium-emphasis mb-1">
                      <v-icon size="14" class="flex-shrink-0">mdi-nas</v-icon>
                      <span class="text-truncate">{{ server.name }}</span>
                    </div>
                    <div class="text-caption text-disabled font-mono">
                      {{ formatDateTime(server.created_at) }}
                    </div>
                  </div>

                  <!-- Train button -->
                  <v-btn
                    icon
                    size="small"
                    variant="tonal"
                    color="primary"
                    :loading="trainingStates[server.id]"
                    @click="trainModel(server)"
                    aria-label="Retrain AI model for this device"
                  >
                    <v-icon size="16">mdi-atom</v-icon>
                    <v-tooltip activator="parent" location="left">Retrain model</v-tooltip>
                  </v-btn>
                </div>

                <!-- Training timestamps -->
                <div v-if="server.last_trained_at || server.next_train_at" class="d-flex flex-wrap gap-4 mb-3">
                  <div v-if="server.last_trained_at" class="d-flex align-center gap-2 text-caption text-medium-emphasis">
                    <v-icon size="14" class="flex-shrink-0">mdi-history</v-icon>
                    <span>Trained {{ formatDateTime(server.last_trained_at) }}</span>
                  </div>
                  <div v-if="server.next_train_at" class="d-flex align-center gap-2 text-caption text-medium-emphasis">
                    <v-icon size="14" class="flex-shrink-0">mdi-calendar-clock</v-icon>
                    <span>Next {{ formatDateTime(server.next_train_at) }}</span>
                  </div>
                </div>

                <!-- Diagnostics -->
                <div v-if="server.prediction" class="mt-1">
                  <!-- Row 1: metric badges -->
                  <div class="d-flex flex-wrap gap-2 mb-2">
                    <!-- Health metric -->
                    <div
                      class="diag-metric d-flex align-center gap-2 rounded-lg px-3 py-2 border"
                      :class="server.prediction.is_validated ? 'diag-ok' : 'diag-alert'"
                    >
                      <div
                        class="status-dot flex-shrink-0"
                        :class="server.prediction.is_validated ? 'dot-online' : 'dot-alert pulse-opacity'"
                      ></div>
                      <div class="d-flex flex-column py-1">
                        <span class="diag-label mb-1">Health</span>
                        <span
                          class="diag-value font-mono"
                          :class="`text-${getDataQuality(server.prediction).color}`"
                        >
                          {{ server.prediction.confidence_label || getDataQuality(server.prediction).label }}
                        </span>
                      </div>
                    </div>

                    <!-- Anomaly metric -->
                    <div
                      class="diag-metric d-flex align-center gap-2 rounded-lg px-3 py-2 border"
                      :class="server.prediction.is_validated ? 'diag-ok' : 'diag-alert'"
                    >
                      <v-icon size="14" class="text-medium-emphasis flex-shrink-0">mdi-pulse</v-icon>
                      <div class="d-flex flex-column py-1">
                        <span class="diag-label mb-1">Anomaly Score</span>
                        <span class="diag-value font-mono">
                          {{
                            server.prediction.anomaly_score !== undefined
                              ? (server.prediction.anomaly_score * 100).toFixed(1) + '%'
                              : server.prediction.reconstruction_error?.toFixed(4) || '0.0000'
                          }}
                        </span>
                        <v-tooltip activator="parent" location="top">
                          0% = fully normal. Higher values indicate unusual behavior.
                        </v-tooltip>
                      </div>
                    </div>
                  </div>

                  <!-- Row 2: alert chips -->
                  <div
                    v-if="!server.prediction.is_validated || server.prediction.trigger_heavy_logging"
                    class="d-flex flex-wrap gap-2"
                  >
                    <v-chip
                      v-if="!server.prediction.is_validated"
                      size="small"
                      color="error"
                      variant="tonal"
                      class="font-weight-bold pulse-opacity"
                    >
                      <v-icon start size="13">mdi-alert-outline</v-icon>
                      Anomaly Detected
                    </v-chip>

                    <v-chip
                      v-if="server.prediction.trigger_heavy_logging"
                      size="small"
                      color="error"
                      variant="flat"
                      class="font-weight-bold pulse-opacity"
                    >
                      <v-icon start size="13">mdi-radar</v-icon>
                      Deep Log Active
                      <v-tooltip activator="parent" location="top">
                        Instability detected — deep logging enabled
                      </v-tooltip>
                    </v-chip>
                  </div>
                </div>

                <!-- Hardware specs -->
                <div v-if="server.spec" class="d-flex flex-wrap gap-2 mt-3">
                  <div
                    v-for="hw in [
                      { label: 'CPU', val: server.spec.cpu_cores + ' cores', icon: 'mdi-cpu-64-bit' },
                      { label: 'RAM', val: Math.round(server.spec.ram_total_gb || 0) + ' GB', icon: 'mdi-memory' },
                      { label: 'Disk', val: Math.round(server.spec.storage_total_gb || 0) + ' GB', icon: 'mdi-harddisk' },
                    ]"
                    :key="hw.label"
                    class="hw-tag d-flex align-center gap-2 px-3 py-1 rounded-lg"
                  >
                    <v-icon size="14" class="text-medium-emphasis flex-shrink-0">{{ hw.icon }}</v-icon>
                    <span class="text-caption font-mono text-medium-emphasis">{{ hw.val }}</span>
                  </div>
                </div>
              </div>

              <!-- TRAINING SCHEDULE -->
              <div v-if="server.next_train_at" class="pa-4 pa-sm-5 section-divider">
                <div class="d-flex justify-space-between align-center mb-3">
                  <div class="d-flex align-center gap-2">
                    <v-icon size="14" color="primary">mdi-brain-sync</v-icon>
                    <span class="text-caption font-weight-semibold text-primary">Model Training</span>
                  </div>
                  <v-chip size="x-small" color="primary" variant="tonal" class="font-weight-bold">
                    {{ getSyncProgress(server.last_trained_at, server.next_train_at) }}% ready
                  </v-chip>
                </div>

                <div class="countdown-grid mb-3">
                  <div
                    v-for="(unit, key) in getCountdownUnits(server.next_train_at)"
                    :key="key"
                    class="countdown-unit text-center pa-2 rounded-lg"
                  >
                    <div class="countdown-value font-weight-bold font-mono leading-none mb-1">{{ unit.val }}</div>
                    <div class="text-disabled" style="font-size: 9px; letter-spacing: 0.05em">{{ unit.label }}</div>
                  </div>
                </div>

                <v-progress-linear
                  :model-value="getSyncProgress(server.last_trained_at, server.next_train_at)"
                  height="3"
                  color="primary"
                  rounded
                ></v-progress-linear>
              </div>

              <!-- FORECAST CONTENT -->
              <div class="pa-4 pa-sm-5">
                <div
                  v-if="server.prediction && server.prediction.status !== 'insufficient_data'"
                >
                  <!-- Uptime forecast panel -->
                  <div class="forecast-panel rounded-xl pa-5 mb-6 position-relative overflow-hidden">
                    <div class="d-flex flex-column flex-md-row align-center align-md-stretch justify-space-between gap-6">
                      <!-- Left: longevity value -->
                      <div class="flex-grow-1 text-center text-md-start" style="min-width: 0">
                        <div class="text-caption text-medium-emphasis font-weight-medium mb-2 text-uppercase" style="letter-spacing: 0.06em">
                          Uptime Forecast
                        </div>
                        <div class="forecast-value font-weight-bold font-mono d-flex flex-wrap align-baseline justify-center justify-md-start mb-2">
                          {{ formatHoursHuman(server.prediction.predicted_hours).split(' ')[0] }}
                          <span class="forecast-unit text-medium-emphasis ms-2">
                            {{ formatHoursHuman(server.prediction.predicted_hours).split(' ')[1] }}
                          </span>
                        </div>
                        <div v-if="server.prediction.predicted_date" class="text-caption text-medium-emphasis font-mono mb-2">
                          Until {{ formatDateTime(server.prediction.predicted_date) }}
                        </div>
                        <div class="d-flex align-center justify-center justify-md-start gap-2">
                          <v-icon size="15" class="text-medium-emphasis flex-shrink-0">mdi-account-group-outline</v-icon>
                          <span class="text-caption text-medium-emphasis">
                            ~{{ server.prediction.predicted_users }} users impacted
                          </span>
                        </div>
                      </div>

                      <!-- Right: confidence gauge -->
                      <div class="d-flex flex-column align-center flex-shrink-0">
                        <v-progress-circular
                          :model-value="server.prediction.confidence_score"
                          :color="getStatusColor(server.prediction.status)"
                          :size="72"
                          width="5"
                          class="mb-1"
                        >
                          <span class="text-body-2 font-weight-bold font-mono">
                            {{ Math.round(server.prediction.confidence_score || 0) }}%
                          </span>
                        </v-progress-circular>
                        <span class="text-caption text-medium-emphasis">Confidence</span>
                        <v-tooltip activator="parent" location="top">
                          <div class="text-caption font-weight-bold mb-1">{{ server.prediction.confidence_label }}</div>
                          <ul class="pa-0 ma-0 list-none text-caption">
                            <li v-for="(reason, i) in server.prediction.reasons" :key="i" class="mb-1">• {{ reason }}</li>
                          </ul>
                        </v-tooltip>
                      </div>
                    </div>

                    <!-- Alert banners -->
                    <div class="mt-3 d-flex flex-column gap-2">
                      <div
                        v-if="server.prediction.is_recurring"
                        class="alert-banner alert-error d-flex align-center gap-3 px-4 py-3 rounded-lg"
                      >
                        <v-icon size="16" color="error" class="flex-shrink-0">mdi-cached</v-icon>
                        <span class="text-caption font-weight-medium text-error">
                          Recurring issue detected — 3× this week
                        </span>
                      </div>
                      <div
                        v-if="server.prediction.forecast_anomaly_minutes !== null && server.prediction.forecast_anomaly_minutes !== undefined && server.prediction.forecast_anomaly_minutes <= 60"
                        class="alert-banner alert-warning d-flex align-center gap-3 px-4 py-3 rounded-lg"
                      >
                        <v-icon size="16" color="warning" class="pulse-opacity flex-shrink-0">mdi-clock-alert-outline</v-icon>
                        <span class="text-caption font-weight-medium text-warning">
                          Expected anomaly in {{ server.prediction.forecast_anomaly_minutes === 0 ? 'any second' : server.prediction.forecast_anomaly_minutes + ' min' }}
                        </span>
                      </div>
                    </div>

                    <div class="mt-3 text-caption text-disabled text-center text-md-end">
                      Based on <strong>{{ server.prediction.based_on_data_days }} days</strong> of operational history
                    </div>
                    <div
                      class="forecast-accent"
                      :class="`bg-${getStatusColor(server.prediction.status)}`"
                    ></div>
                  </div>

                  <!-- Forecast Comparison -->
                  <div class="mb-5">
                    <div class="d-flex justify-space-between align-center mb-3">
                      <span class="section-label">Forecast Comparison</span>
                      <span class="text-caption text-disabled">AI vs. Stress test</span>
                    </div>
                    <div class="comparison-box pa-4 rounded-lg">
                      <div class="mb-4">
                        <div class="d-flex justify-space-between align-center text-caption mb-2">
                          <span class="text-medium-emphasis d-flex align-center gap-2">
                            <v-icon size="14" color="primary" class="flex-shrink-0">mdi-brain</v-icon>
                            Neural Forecast
                          </span>
                          <span class="font-weight-bold text-primary font-mono">
                            {{ formatHoursHuman(server.prediction.predicted_hours) }}
                          </span>
                        </div>
                        <div class="bar-track">
                          <div
                            class="bar-fill bg-primary"
                            :style="{
                              width: Math.min(100, (server.prediction.predicted_hours / (server.prediction.sanity_predicted_hours || server.prediction.predicted_hours || 1)) * 50) + '%',
                            }"
                          ></div>
                        </div>
                      </div>
                      <div>
                        <div class="d-flex justify-space-between align-center text-caption mb-2">
                          <span class="text-medium-emphasis d-flex align-center gap-2">
                            <v-icon size="14" color="secondary" class="flex-shrink-0">mdi-calculator</v-icon>
                            Stress Sanity
                          </span>
                          <span class="font-weight-bold text-secondary font-mono">
                            {{ formatHoursHuman(server.prediction.sanity_predicted_hours || 0) }}
                          </span>
                        </div>
                        <div class="bar-track">
                          <div
                            class="bar-fill bg-secondary"
                            :style="{
                              width: Math.min(100, ((server.prediction.sanity_predicted_hours || 0) / (server.prediction.predicted_hours || 1)) * 50) + '%',
                            }"
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Training stats -->
                  <div class="training-stats d-flex flex-wrap justify-space-between align-center gap-3 mb-5 pa-4 rounded-lg">
                    <div>
                      <div class="text-caption text-disabled font-weight-medium mb-1">Training Volume</div>
                      <div class="text-body-2 font-mono font-weight-bold">
                        {{ formatNumber(server.prediction.total_rows) }}
                        <span class="text-caption text-disabled ml-1">datapoints</span>
                      </div>
                    </div>
                    <v-divider vertical class="opacity-20 d-none d-sm-block" />
                    <div class="text-left text-sm-right">
                      <div class="text-caption text-disabled font-weight-medium mb-1">Data Horizon</div>
                      <div class="text-caption font-mono text-medium-emphasis">
                        {{ server.prediction.based_on_data_days }} days
                      </div>
                    </div>
                  </div>

                  <!-- Feature Importance -->
                  <div v-if="server.prediction.feature_importance" class="mb-5">
                    <div class="d-flex justify-space-between align-center mb-3">
                      <span class="section-label">Feature Importance</span>
                      <div v-if="server.prediction.feature_importance?.top_cause" class="d-flex align-center gap-2">
                        <v-icon size="15" color="primary" class="flex-shrink-0">mdi-target-variant</v-icon>
                        <span class="text-caption font-weight-bold text-primary">
                          {{ server.prediction.feature_importance.top_cause }}
                          ({{ Math.round(server.prediction.feature_importance.cause_confidence || 0) }}%)
                        </span>
                      </div>
                      <v-icon v-if="!server.prediction.feature_importance?.top_cause" size="14" class="text-disabled">
                        mdi-chart-scatter-plot
                      </v-icon>
                    </div>
                    <v-row>
                      <template v-for="(val, key) in server.prediction.feature_importance" :key="key">
                        <v-col v-if="typeof val === 'number'" cols="12" sm="6" md="3">
                          <div class="feature-card pa-4 rounded-lg text-center h-100">
                            <div class="text-caption text-disabled font-weight-medium mb-3" style="text-transform: capitalize">
                              {{ key }}
                            </div>
                            <v-progress-linear
                              :model-value="val"
                              height="4"
                              rounded
                              :color="getStatusColor(server.prediction.status)"
                              class="mb-3"
                            ></v-progress-linear>
                            <div class="text-caption font-mono font-weight-bold">{{ Math.round(val) }}%</div>
                          </div>
                        </v-col>
                      </template>
                    </v-row>
                  </div>

                  <!-- Recommendations -->
                  <div v-if="server.prediction.solutions?.length" class="mb-5">
                    <div class="section-label mb-3">Recommendations</div>
                    <div class="d-flex flex-column gap-2">
                      <template v-for="(s, i) in server.prediction.solutions" :key="i">
                        <v-btn
                          v-if="typeof s === 'object' && s !== null"
                          variant="tonal"
                          size="small"
                          class="text-none justify-start px-4 py-2 rec-btn h-auto"
                          rounded="lg"
                          block
                          :color="s.action === 'investigate' ? 'secondary' : 'primary'"
                        >
                          <template v-slot:prepend>
                            <v-icon size="20" class="me-3">
                              {{
                                s.action === 'kill_process' ? 'mdi-skull-crossbones' :
                                s.action === 'scale_ram' ? 'mdi-memory-plus' :
                                s.action === 'forensics' ? 'mdi-magnify-expand' : 'mdi-information-outline'
                              }}
                            </v-icon>
                          </template>
                          <div class="text-left w-100 py-1">
                            <div class="text-caption font-weight-bold mb-1">{{ s.title }}</div>
                            <div v-if="s.meta" class="text-caption text-disabled">{{ s.action.replace('_', ' ') }}</div>
                          </div>
                          <v-icon end size="16" class="ms-auto">mdi-chevron-right</v-icon>
                        </v-btn>
                        <div
                          v-else
                          class="rec-tag text-caption pa-2 rounded-lg d-flex align-center gap-2"
                        >
                          <v-icon size="10" color="primary">mdi-circle-medium</v-icon>
                          <span class="text-medium-emphasis">{{ s }}</span>
                        </div>
                      </template>
                    </div>
                  </div>

                  <!-- Data range footer -->
                  <div class="border-t border-thin pt-4">
                    <div class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-2">
                      <div class="d-flex align-center gap-2">
                        <v-icon size="15" class="text-disabled flex-shrink-0">mdi-database-eye</v-icon>
                        <span class="text-caption text-disabled font-weight-medium">Training Volume</span>
                      </div>
                      <span class="text-caption font-mono font-weight-bold">
                        {{ server.prediction.total_rows?.toLocaleString() || 0 }} rows
                      </span>
                    </div>
                    <div
                      v-if="server.prediction.data_start_date && server.prediction.data_end_date"
                      class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center gap-2 mt-3"
                    >
                      <div class="d-flex align-center gap-2">
                        <v-icon size="15" class="text-disabled flex-shrink-0">mdi-calendar-range</v-icon>
                        <span class="text-caption text-disabled font-weight-medium">Temporal Scope</span>
                      </div>
                      <span class="text-caption font-mono text-medium-emphasis text-sm-end">
                        {{ formatDateTime(server.prediction.data_start_date) }} →
                        {{ formatDateTime(server.prediction.data_end_date) }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Insufficient data -->
                <div
                  v-else
                  class="d-flex flex-column align-center justify-center py-10 gap-3"
                >
                  <v-progress-circular indeterminate color="primary" size="40" width="3" />
                  <span class="text-caption text-medium-emphasis font-weight-medium">
                    Analyzing behavioral patterns...
                  </span>
                </div>
              </div>
            </v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" v-if="servers.length === 0">
          <v-empty-state
            icon="mdi-brain-off"
            title="No AI Data Available"
            text="Awaiting initial metric data from servers to begin AI baseline analysis."
            class="page-header rounded-xl py-12"
          ></v-empty-state>
        </v-col>
      </v-row>

      <!-- SNACKBAR -->
      <v-snackbar
        v-model="notification.show"
        :color="notification.color"
        timeout="4000"
        :location="snackbarLocation"
        variant="flat"
      >
        <div class="d-flex align-center gap-2">
          <v-icon>mdi-check-circle-outline</v-icon>
          <span class="font-weight-medium">{{ notification.message }}</span>
        </div>
        <template v-slot:actions>
          <v-btn variant="text" icon="mdi-close" @click="notification.show = false"></v-btn>
        </template>
      </v-snackbar>
    </div>
  </v-container>
</template>

<style scoped>
.ai-page-wrap {
  overflow-x: clip;
  max-width: 100vw;
}

.ai-insights-container {
  max-width: 1600px;
  margin: 0 auto;
  padding-bottom: clamp(2rem, 8vw, 80px);
}

/* --- PAGE HEADER --- */
.page-header {
  background: rgba(var(--v-theme-surface), 0.9);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--v-border-color), 0.12);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06), 0 4px 20px rgba(0, 0, 0, 0.04);
}

.header-icon-wrap {
  width: 44px;
  height: 44px;
  background: rgba(var(--v-theme-primary), 0.08);
  border: 1px solid rgba(var(--v-theme-primary), 0.16);
}

.live-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 6px rgba(34, 197, 94, 0.6);
  animation: livePulse 2s infinite ease-in-out;
  flex-shrink: 0;
}

@keyframes livePulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%       { opacity: 0.5; transform: scale(0.85); }
}

/* --- KPI CARDS --- */
.kpi-card {
  background: rgba(var(--v-theme-surface), 0.9);
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-top: 3px solid transparent;
  position: relative;
  overflow: hidden;
  transition: box-shadow 0.2s ease;
}

.kpi-card:hover {
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.kpi-card.kpi-primary  { border-top-color: rgb(var(--v-theme-primary)); }
.kpi-card.kpi-error    { border-top-color: rgb(var(--v-theme-error)); }
.kpi-card.kpi-success  { border-top-color: rgb(var(--v-theme-success)); }
.kpi-card.kpi-warning  { border-top-color: rgb(var(--v-theme-warning)); }

.kpi-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  animation: kpiPulse 1.8s infinite ease-in-out;
}

@keyframes kpiPulse {
  0%, 100% { transform: scale(1); opacity: 0.9; }
  50%       { transform: scale(1.4); opacity: 0.5; }
}

/* --- SERVER CARDS --- */
.server-card {
  background: rgba(var(--v-theme-surface), 0.95) !important;
  border: 1px solid rgba(var(--v-border-color), 0.1) !important;
  border-radius: 16px !important;
  border-left: 4px solid rgba(var(--v-border-color), 0.15) !important;
  overflow: hidden;
  transition: box-shadow 0.25s ease, border-color 0.25s ease;
}

.server-card.status-critical { border-left-color: rgb(var(--v-theme-error)) !important; }
.server-card.status-warning  { border-left-color: rgb(var(--v-theme-warning)) !important; }
.server-card.status-healthy  { border-left-color: rgb(var(--v-theme-success)) !important; }
.server-card.status-insufficient_data { border-left-color: rgb(var(--v-theme-info)) !important; }

@media (hover: hover) and (pointer: fine) {
  .server-card:hover {
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1) !important;
  }
}

.card-updated {
  animation: cardFlash 5s ease-out;
}

@keyframes cardFlash {
  0%   { box-shadow: 0 0 0 2px rgb(var(--v-theme-primary)); }
  20%  { box-shadow: 0 0 20px 4px rgba(var(--v-theme-primary), 0.25); }
  100% { box-shadow: none; }
}

.animate-in {
  opacity: 0;
  animation: fadeSlideUp 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes fadeSlideUp {
  from { opacity: 0; transform: translateY(16px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* --- SECTION DIVIDER --- */
.section-divider {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

/* --- DIAGNOSTICS METRICS --- */
.diag-metric {
  transition: border-color 0.2s ease;
  min-width: 0;
}

.diag-metric.diag-ok {
  border-color: rgba(var(--v-theme-success), 0.2) !important;
  background: rgba(var(--v-theme-success), 0.04) !important;
}

.diag-metric.diag-alert {
  border-color: rgba(var(--v-theme-error), 0.2) !important;
  background: rgba(var(--v-theme-error), 0.04) !important;
}

.diag-label {
  font-size: 10px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.5);
  letter-spacing: 0.05em;
  line-height: 1.4;
  text-transform: uppercase;
}

.diag-value {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.5;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.status-dot.dot-online {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 6px rgba(var(--v-theme-success), 0.5);
}

.status-dot.dot-alert {
  background: rgb(var(--v-theme-error));
  box-shadow: 0 0 6px rgba(var(--v-theme-error), 0.5);
}

/* --- HARDWARE TAGS --- */
.hw-tag {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-border-color), 0.08);
}

/* --- TRAINING COUNTDOWN --- */
.countdown-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(3.25rem, 1fr));
  gap: 0.5rem;
}

@media (min-width: 400px) {
  .countdown-grid {
    grid-template-columns: repeat(auto-fit, minmax(3.75rem, 1fr));
  }
}

.countdown-unit {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-border-color), 0.08);
}

.countdown-value {
  font-size: clamp(1rem, 3.5vw, 1.25rem);
}

/* --- FORECAST PANEL --- */
.forecast-panel {
  background: rgba(var(--v-theme-primary), 0.04);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
}

.forecast-value {
  font-size: clamp(1.6rem, 6vw, 2.25rem);
  line-height: 1.1;
}

.forecast-unit {
  font-size: clamp(0.9rem, 3vw, 1.2rem);
}

.forecast-accent {
  position: absolute;
  top: -30px;
  right: -30px;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.12;
  pointer-events: none;
}

/* --- ALERT BANNERS --- */
.alert-banner {
  background: rgba(var(--v-theme-error), 0.06);
  border: 1px solid rgba(var(--v-theme-error), 0.2);
}

.alert-banner.alert-warning {
  background: rgba(var(--v-theme-warning), 0.06);
  border-color: rgba(var(--v-theme-warning), 0.2);
}

/* --- COMPARISON BARS --- */
.comparison-box {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), 0.08);
}

.bar-track {
  height: 5px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 3px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 3px;
  transition: width 1.2s cubic-bezier(0.34, 1.56, 0.64, 1);
}

/* --- TRAINING STATS --- */
.training-stats {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-left: 3px solid rgba(var(--v-theme-primary), 0.3);
}

/* --- FEATURE IMPORTANCE --- */
.feature-card {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-border-color), 0.08);
}

/* --- RECOMMENDATIONS --- */
.rec-btn {
  transition: transform 0.15s ease;
  border: 1px solid rgba(var(--v-theme-primary), 0.1) !important;
}

.rec-btn:hover {
  transform: translateX(3px);
}

.rec-tag {
  background: rgba(var(--v-theme-primary), 0.04);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
}

/* --- SECTION LABEL --- */
.section-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.6);
  letter-spacing: 0.01em;
}

/* --- SHARED --- */
.font-mono {
  font-family: "JetBrains Mono", "Fira Code", "Courier New", monospace !important;
}

.font-sans {
  font-family: inherit !important;
}

.pulse-opacity {
  animation: pulseOpacity 2s infinite ease-in-out;
}

@keyframes pulseOpacity {
  0%, 100% { opacity: 0.35; }
  50%       { opacity: 1; }
}

.list-none {
  list-style: none;
}
</style>

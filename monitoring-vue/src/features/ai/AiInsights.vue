<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { useRouter } from "vue-router";
import axios from "@utils/axios";
import {
  formatHoursHuman,
  formatDateTime,
  formatDaysHuman,
  formatTrainingDuration,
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
const router = useRouter();

const { on, connect, syncDeviceRooms } = useSocket();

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

// Each device pushes its AI updates on its own channel: subscribe to the listed ones
watch(
  () => servers.value.map((s: any) => s.device_id ?? s.id),
  (ids) => syncDeviceRooms(ids),
  { immediate: true },
);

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
            <!-- ═══ TOP BAR ═══ -->
            <div class="nc-topbar">
              <div
                class="nc-status-stripe"
                :class="`bg-${getStatusColor(server.status)}`"
              ></div>
              <div class="nc-topbar__content">
                <div class="nc-topbar__left">
                  <div class="nc-topbar__name-row">
                    <span class="nc-topbar__name">{{ server.name }}</span>
                    <v-chip
                      v-if="server.spec?.os_name"
                      size="x-small"
                      variant="flat"
                      class="neural-os-chip px-2"
                    >
                      {{ server.spec.os_name }}
                    </v-chip>
                  </div>
                  <div class="nc-topbar__ip-row">
                    <span class="nc-topbar__ip">{{ server.ip_address }}</span>
                    <v-chip
                      size="x-small"
                      class="text-uppercase font-weight-black nc-topbar__status-chip"
                      :color="getStatusColor(server.status)"
                      variant="flat"
                    >
                      {{ server.status }}
                    </v-chip>
                  </div>
                </div>
                <div class="nc-topbar__actions">
                  <v-btn
                    icon
                    size="x-small"
                    variant="text"
                    color="primary"
                    :loading="trainingStates[server.id]"
                    @click="trainModel(server)"
                    title="Train Model"
                  >
                    <v-icon size="18">mdi-atom</v-icon>
                  </v-btn>
                  <v-btn
                    icon
                    size="x-small"
                    variant="text"
                    @click="
                      router.push({
                        name: 'devices.show',
                        params: { id: server.id },
                      })
                    "
                    title="View Device"
                  >
                    <v-icon size="18">mdi-open-in-new</v-icon>
                  </v-btn>
                </div>
              </div>
            </div>

            <!-- ═══ DIAGNOSTICS RIBBON ═══ -->
            <div v-if="server.prediction" class="nc-ribbon">
              <div class="nc-ribbon__item">
                <div
                  class="nc-ribbon__dot"
                  :class="
                    server.prediction.is_validated
                      ? 'nc-ribbon__dot--ok'
                      : 'nc-ribbon__dot--alert'
                  "
                ></div>
                <span class="nc-ribbon__label">QUAL</span>
                <span
                  class="nc-ribbon__val"
                  :class="`text-${getDataQuality(server.prediction).color}`"
                  >{{ getDataQuality(server.prediction).label }}</span
                >
              </div>
              <div class="nc-ribbon__sep"></div>
              <div class="nc-ribbon__item">
                <span class="nc-ribbon__label">TRC</span>
                <span class="nc-ribbon__val">{{
                  server.prediction.reconstruction_error?.toFixed(4) || "0.0000"
                }}</span>
              </div>
              <div
                v-if="getPrimaryDriver(server.prediction.feature_importance)"
                class="nc-ribbon__sep"
              ></div>
              <div
                v-if="getPrimaryDriver(server.prediction.feature_importance)"
                class="nc-ribbon__item"
              >
                <v-icon size="10" color="primary" class="mr-1"
                  >mdi-axis-z-arrow</v-icon
                >
                <span class="nc-ribbon__label">DRIVER</span>
                <span class="nc-ribbon__val text-primary">
                  {{
                    getPrimaryDriver(server.prediction.feature_importance)?.key
                  }}
                  ({{
                    getPrimaryDriver(server.prediction.feature_importance)?.val
                  }}%)
                </span>
              </div>
              <v-chip
                v-if="!server.prediction.is_validated"
                size="x-small"
                color="error"
                variant="tonal"
                class="nc-ribbon__anomaly ml-auto"
              >
                <v-icon start size="10" class="mr-1">mdi-alert-outline</v-icon>
                ANOMALY
              </v-chip>
            </div>

            <!-- ═══ HARDWARE SPECS ═══ -->
            <div v-if="server.spec" class="nc-specs">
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
                class="nc-spec-badge"
              >
                <v-icon size="11" class="opacity-50">{{ hw.icon }}</v-icon>
                <span class="nc-spec-badge__val">{{ hw.val }}</span>
              </div>
            </div>

            <!-- ═══ CALIBRATION COUNTDOWN ═══ -->
            <div
              v-if="
                server.next_train_at || server.prediction?.status === 'training'
              "
              class="nc-calibration"
            >
              <div class="nc-calibration__header">
                <v-icon size="13" color="primary" class="pulse-opacity mr-2"
                  >mdi-brain-sync</v-icon
                >
                <span class="nc-calibration__title">Neural Calibration</span>
                <v-chip
                  size="x-small"
                  color="primary"
                  variant="flat"
                  class="nc-calibration__chip ml-auto"
                >
                  <template v-if="server.prediction?.status === 'training'">
                    TRAINING...
                  </template>
                  <template v-else>
                    {{ getSyncProgress(server) }}% READY
                  </template>
                </v-chip>
              </div>

              <template v-if="server.prediction?.status === 'training'">
                <div class="py-4 px-2">
                  <v-progress-linear
                    indeterminate
                    color="primary"
                    height="2"
                    rounded
                  ></v-progress-linear>
                </div>
              </template>
              <template v-else-if="server.next_train_at">
                <div class="nc-countdown">
                  <div
                    v-for="(unit, key) in getCountdownUnits(
                      server.next_train_at,
                    )"
                    :key="key"
                    class="nc-countdown__unit"
                  >
                    <div class="nc-countdown__val">{{ unit.val }}</div>
                    <div class="nc-countdown__label">{{ unit.label }}</div>
                  </div>
                </div>
                <v-progress-linear
                  :model-value="getSyncProgress(server)"
                  height="2"
                  color="primary"
                  rounded
                  class="nc-calibration__bar"
                ></v-progress-linear>
              </template>
            </div>

            <!-- ═══ FORECAST HERO ═══ -->
            <div class="nc-body">
              <div
                v-if="
                  server.prediction &&
                  server.prediction.status !== 'insufficient_data'
                "
              >
                <div class="nc-hero">
                  <div class="nc-hero__left">
                    <div class="nc-hero__label">Longevity Forecast</div>
                    <div class="nc-hero__value">
                      <template
                        v-if="
                          server.prediction?.total_rows &&
                          server.prediction.total_rows > 0
                        "
                      >
                        <template>
                          <span class="nc-hero__optimal">OPTIMAL</span>
                          <span class="nc-hero__unit">{{
                            formatHoursHuman(
                              server.prediction.predicted_hours,
                            ).split(" ")[0]
                          }}</span>
                          <span class="nc-hero__unit">{{
                            formatHoursHuman(
                              server.prediction.predicted_hours,
                            ).split(" ")[1]
                          }}</span>
                          <!-- <span class="nc-hero__unit">1YR+</span> -->
                          <!-- <span class="nc-hero__unit">
                            {{
                              formatHoursHuman(
                                server.prediction.predicted_hours,
                              )
                            }}
                          </span> -->
                        </template>
                      </template>
                      <template v-else>
                        <span class="nc-hero__collecting">COLLECTING...</span>
                      </template>
                    </div>
                    <div
                      v-if="server.prediction.predicted_date"
                      class="nc-hero__date"
                    >
                      UNTIL
                      {{ formatDateTime(server.prediction.predicted_date) }}
                    </div>
                    <div
                      v-if="server.prediction.predicted_users"
                      class="nc-hero__users"
                    >
                      <v-icon size="12" class="mr-1"
                        >mdi-account-group-outline</v-icon
                      >
                      ~{{ server.prediction.predicted_users }} users impacted
                    </div>
                  </div>

                  <!-- Gauges -->
                  <div class="nc-gauges">
                    <div class="nc-gauge">
                      <v-progress-circular
                        :model-value="
                          server.prediction.accuracy !== undefined
                            ? server.prediction.accuracy
                            : 95
                        "
                        color="info"
                        size="52"
                        width="4"
                      >
                        <span class="nc-gauge__num text-info"
                          >{{
                            Math.round(
                              server.prediction.accuracy !== undefined
                                ? server.prediction.accuracy
                                : 95,
                            )
                          }}%</span
                        >
                      </v-progress-circular>
                      <span class="nc-gauge__label">Accuracy</span>
                    </div>
                    <div class="nc-gauge">
                      <v-progress-circular
                        :model-value="server.prediction.confidence_score"
                        :color="getStatusColor(server.prediction.status)"
                        size="52"
                        width="4"
                      >
                        <span
                          class="nc-gauge__num"
                          :class="`text-${getStatusColor(server.prediction.status)}`"
                          >{{
                            Math.round(server.prediction.confidence_score || 0)
                          }}%</span
                        >
                      </v-progress-circular>
                      <span class="nc-gauge__label">Trust</span>
                    </div>
                  </div>
                  <div
                    class="nc-hero__accent"
                    :class="`bg-${getStatusColor(server.prediction.status)}`"
                  ></div>
                </div>

                <!-- Trust footer -->
                <div
                  v-if="server.prediction.based_on_data_days"
                  class="nc-trust-footer"
                >
                  Calibrated on
                  <b>{{
                    formatDaysHuman(server.prediction.based_on_data_days)
                  }}</b>
                  of operational history
                </div>

                <!-- ═══ SANITY COMPARISON ═══ -->
                <div class="nc-sanity">
                  <div class="nc-sanity__header">
                    <span class="nc-section-label">Sanity Comparison</span>
                    <span class="nc-sanity__sub">AI vs Manual Stress</span>
                  </div>
                  <div class="nc-sanity__bars">
                    <div class="nc-sanity__row">
                      <div class="nc-sanity__row-label">
                        <v-icon size="10" color="primary" class="mr-1"
                          >mdi-brain</v-icon
                        >
                        NEURAL
                      </div>
                      <div class="nc-sanity__bar-wrap">
                        <div
                          class="nc-sanity__bar bg-primary"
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
                      <span class="nc-sanity__row-val text-primary">{{
                        formatHoursHuman(server.prediction.predicted_hours)
                      }}</span>
                    </div>
                    <div class="nc-sanity__row">
                      <div class="nc-sanity__row-label">
                        <v-icon size="10" color="secondary" class="mr-1"
                          >mdi-calculator</v-icon
                        >
                        STRESS
                      </div>
                      <div class="nc-sanity__bar-wrap">
                        <div
                          class="nc-sanity__bar bg-secondary"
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
                      <span class="nc-sanity__row-val text-secondary">{{
                        formatHoursHuman(
                          server.prediction.sanity_predicted_hours || 0,
                        )
                      }}</span>
                    </div>
                  </div>
                </div>

                <!-- ═══ TRAINING METRICS ═══ -->
                <div class="nc-metrics-row">
                  <div class="nc-metric">
                    <div class="nc-metric__label">Training Volume</div>
                    <div class="nc-metric__val">
                      {{ formatNumber(server.prediction.total_rows) }}
                      <span class="nc-metric__unit">rows</span>
                    </div>
                  </div>
                  <div class="nc-metric">
                    <div class="nc-metric__label">Intelligence Horizon</div>
                    <div class="nc-metric__val">
                      {{
                        formatDaysHuman(server.prediction.based_on_data_days)
                      }}
                    </div>
                  </div>
                </div>

                <!-- ═══ IMPACT PROFILE ═══ -->
                <div
                  v-if="server.prediction.feature_importance"
                  class="nc-impact"
                >
                  <div class="nc-section-label mb-3">Impact Profile</div>
                  <div class="nc-impact__grid">
                    <template
                      v-for="(val, key) in server.prediction.feature_importance"
                      :key="key"
                    >
                      <div
                        v-if="typeof val === 'number'"
                        class="nc-impact__item"
                      >
                        <div class="nc-impact__item-header">
                          <span class="nc-impact__item-label">{{
                            key.toUpperCase()
                          }}</span>
                          <span class="nc-impact__item-val"
                            >{{ Math.round(val) }}%</span
                          >
                        </div>
                        <v-progress-linear
                          :model-value="val"
                          height="3"
                          rounded
                          :color="getStatusColor(server.prediction.status)"
                        ></v-progress-linear>
                      </div>
                    </template>
                  </div>
                </div>

                <!-- ═══ NEURAL GUIDANCE ═══ -->
                <div
                  v-if="server.prediction?.system_insight"
                  class="nc-insight"
                >
                  <div class="nc-insight__header">
                    <v-icon size="12" class="mr-1">mdi-chat-processing</v-icon>
                    Neural Guidance
                  </div>
                  <div class="nc-insight__text">
                    {{ server.prediction.system_insight }}
                  </div>
                </div>

                <!-- ═══ RECOMMENDATIONS ═══ -->
                <div
                  v-if="server.prediction.solutions?.length"
                  class="nc-solutions"
                >
                  <div class="nc-section-label mb-2">Recommendations</div>
                  <div class="nc-solutions__list">
                    <div
                      v-for="(s, i) in server.prediction.solutions.slice(0, 3)"
                      :key="i"
                      class="nc-solution-tag"
                    >
                      <v-icon size="8" class="mr-2" color="primary"
                        >mdi-circle-medium</v-icon
                      >
                      <span>{{ s }}</span>
                    </div>
                  </div>
                </div>

                <!-- ═══ TEMPORAL SCOPE ═══ -->
                <div
                  v-if="
                    server.prediction.data_start_date &&
                    server.prediction.data_end_date
                  "
                  class="nc-temporal"
                >
                  <v-icon size="11" class="mr-1 opacity-40"
                    >mdi-calendar-range</v-icon
                  >
                  <span class="nc-temporal__label">Scope</span>
                  <span class="nc-temporal__range">
                    {{ formatDateTime(server.prediction.data_start_date) }}
                    →
                    {{ formatDateTime(server.prediction.data_end_date) }}
                  </span>
                </div>
              </div>

              <!-- TRAINING OR INSUFFICIENT DATA -->
              <div v-else class="nc-empty">
                <v-icon size="36" color="primary" class="mb-3 opacity-20"
                  >mdi-loading mdi-spin</v-icon
                >
                <div class="nc-empty__text">
                  {{
                    server.prediction?.status === "training"
                      ? "CALIBRATING NEURAL MODELS"
                      : "ANALYZING NEURAL PATTERNS"
                  }}
                </div>
              </div>
            </div>

            <!-- ═══ FOOTER TIMESTAMPS ═══ -->
            <div class="nc-footer">
              <span class="nc-footer__item">
                <v-icon size="10" class="mr-1">mdi-clock-outline</v-icon>
                {{ formatDateTime(server.created_at) }}
              </span>
              <span v-if="server.last_trained_at" class="nc-footer__item">
                <v-icon size="10" class="mr-1">mdi-history</v-icon>
                Trained {{ formatDateTime(server.last_trained_at) }}
              </span>
              <span
                v-if="server.prediction?.training_duration_seconds != null"
                class="nc-footer__item"
                title="Time spent training the model"
              >
                <v-icon size="10" class="mr-1">mdi-timer-outline</v-icon>
                Training took {{ formatTrainingDuration(server.prediction.training_duration_seconds) }}
              </span>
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
/* === NEW CARD REDESIGN === */

/* Topbar */
.nc-topbar {
  position: relative;
  background: rgba(var(--v-theme-surface), 0.4);
  border-bottom: 1px solid rgba(var(--v-border-color), 0.05);
}
.nc-status-stripe {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 4px;
}
.nc-topbar__content {
  padding: 16px 20px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.nc-topbar__left {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nc-topbar__name-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nc-topbar__name {
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: rgb(var(--v-theme-primary));
}
.nc-topbar__ip-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.nc-topbar__ip {
  font-size: 20px;
  font-weight: 900;
  letter-spacing: -0.5px;
}
.nc-topbar__status-chip {
  height: 20px !important;
  font-size: 9px !important;
}
.nc-topbar__actions {
  display: flex;
  gap: 4px;
}

/* Ribbon */
.nc-ribbon {
  display: flex;
  align-items: center;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-bottom: 1px solid rgba(var(--v-border-color), 0.05);
  padding: 8px 20px;
  gap: 12px;
}
.nc-ribbon__item {
  display: flex;
  align-items: center;
  gap: 6px;
}
.nc-ribbon__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.nc-ribbon__dot--ok {
  background-color: rgb(var(--v-theme-success));
  box-shadow: 0 0 8px rgba(var(--v-theme-success), 0.4);
}
.nc-ribbon__dot--alert {
  background-color: rgb(var(--v-theme-error));
  box-shadow: 0 0 8px rgba(var(--v-theme-error), 0.4);
  animation: pulse-opacity 2s infinite;
}
.nc-ribbon__label {
  font-size: 8px;
  font-weight: 900;
  opacity: 0.4;
  text-transform: uppercase;
  letter-spacing: 1px;
}
.nc-ribbon__val {
  font-size: 10px;
  font-family: "JetBrains Mono Variable", monospace;
  font-weight: 800;
}
.nc-ribbon__sep {
  width: 1px;
  height: 12px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}
.nc-ribbon__anomaly {
  height: 20px !important;
  font-size: 8px !important;
  font-weight: 900;
  letter-spacing: 1px;
}

/* Specs */
.nc-specs {
  display: flex;
  padding: 12px 20px;
  gap: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.03);
}
.nc-spec-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border-radius: 6px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
.nc-spec-badge__val {
  font-size: 10px;
  font-family: "JetBrains Mono Variable", monospace;
  font-weight: 700;
}

/* Body Content */
.nc-body {
  padding: 20px;
}
.nc-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: rgba(var(--v-theme-primary), 0.03);
  border: 1px solid rgba(var(--v-theme-primary), 0.08);
  border-radius: 12px;
  padding: 20px;
  position: relative;
  overflow: hidden;
}
.nc-hero__left {
  position: relative;
  z-index: 2;
}
.nc-hero__label {
  font-size: 10px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
  margin-bottom: 8px;
}
.nc-hero__value {
  font-family: "JetBrains Mono Variable", monospace;
  font-size: 32px;
  font-weight: 900;
  line-height: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.nc-hero__optimal {
  font-size: 28px;
}
.nc-hero__unit {
  font-size: 16px;
  font-weight: 400;
  opacity: 0.5;
}
.nc-hero__collecting {
  font-size: 20px;
  opacity: 0.3;
}
.nc-hero__date {
  font-size: 10px;
  font-family: "JetBrains Mono Variable", monospace;
  opacity: 0.5;
  margin-top: 8px;
}
.nc-hero__users {
  display: flex;
  align-items: center;
  font-size: 11px;
  font-family: "JetBrains Mono Variable", monospace;
  font-weight: 700;
  opacity: 0.7;
  margin-top: 12px;
}
.nc-hero__accent {
  position: absolute;
  top: 0;
  right: 0;
  width: 150px;
  height: 150px;
  filter: blur(60px);
  opacity: 0.1;
  pointer-events: none;
}
.nc-gauges {
  display: flex;
  gap: 16px;
  position: relative;
  z-index: 2;
}
.nc-gauge {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.nc-gauge__num {
  font-size: 12px;
  font-weight: 900;
  font-family: "JetBrains Mono Variable", monospace;
}
.nc-gauge__label {
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.5;
}
.nc-trust-footer {
  font-size: 10px;
  opacity: 0.4;
  font-style: italic;
  text-align: right;
  margin-top: 8px;
  margin-bottom: 24px;
}

/* Sanity */
.nc-sanity {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 24px;
}
.nc-sanity__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.nc-section-label {
  font-size: 10px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
}
.nc-sanity__sub {
  font-size: 9px;
  font-family: "JetBrains Mono Variable", monospace;
  font-style: italic;
  opacity: 0.4;
}
.nc-sanity__bars {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.nc-sanity__row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.nc-sanity__row-label {
  width: 70px;
  font-size: 9px;
  font-weight: 900;
  opacity: 0.6;
  display: flex;
  align-items: center;
}
.nc-sanity__bar-wrap {
  flex-grow: 1;
  height: 6px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 3px;
  overflow: hidden;
}
.nc-sanity__bar {
  height: 100%;
  border-radius: 3px;
}
.nc-sanity__row-val {
  width: 50px;
  text-align: right;
  font-size: 10px;
  font-weight: 900;
}

/* Metrics Row */
.nc-metrics-row {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
}
.nc-metric {
  flex: 1;
  padding: 12px;
  background: rgba(var(--v-theme-surface), 0.5);
  border-left: 2px solid rgba(var(--v-theme-primary), 0.3);
  border-radius: 0 8px 8px 0;
}
.nc-metric__label {
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
  margin-bottom: 4px;
}
.nc-metric__val {
  font-size: 14px;
  font-weight: 900;
  font-family: "JetBrains Mono Variable", monospace;
}
.nc-metric__unit {
  font-size: 10px;
  font-weight: 400;
  opacity: 0.5;
  font-family: sans-serif;
}

/* Impact */
.nc-impact {
  margin-bottom: 24px;
}
.nc-impact__grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}
.nc-impact__item {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  padding: 8px 12px;
  border-radius: 8px;
}
.nc-impact__item-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
}
.nc-impact__item-label {
  font-size: 9px;
  font-weight: 900;
  opacity: 0.5;
}
.nc-impact__item-val {
  font-size: 10px;
  font-family: "JetBrains Mono Variable", monospace;
  font-weight: 700;
}

/* Insight */
.nc-insight {
  background: rgba(var(--v-theme-primary), 0.04);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
  padding: 12px;
  border-radius: 8px;
  margin-bottom: 24px;
}
.nc-insight__header {
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.5;
  margin-bottom: 4px;
  display: flex;
  align-items: center;
}
.nc-insight__text {
  font-size: 11px;
  font-weight: 500;
  opacity: 0.8;
}

/* Solutions */
.nc-solutions {
  margin-bottom: 24px;
}
.nc-solutions__list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.nc-solution-tag {
  font-size: 10px;
  padding: 6px 10px;
  background: rgba(var(--v-theme-primary), 0.05);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
  border-radius: 6px;
  display: flex;
  align-items: center;
}

/* Temporal */
.nc-temporal {
  display: flex;
  align-items: center;
  padding-top: 16px;
  border-top: 1px solid rgba(var(--v-border-color), 0.05);
}
.nc-temporal__label {
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
  margin-right: 12px;
}
.nc-temporal__range {
  font-size: 10px;
  font-family: "JetBrains Mono Variable", monospace;
  opacity: 0.6;
}

/* Empty */
.nc-empty {
  padding: 60px 20px;
  text-align: center;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
}
.nc-empty__text {
  font-size: 10px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
  margin-top: 12px;
}

/* Calibration */
.nc-calibration {
  background: rgba(var(--v-theme-primary), 0.02);
  border-top: 1px dashed rgba(var(--v-theme-primary), 0.2);
  padding: 16px 20px;
}
.nc-calibration__header {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
}
.nc-calibration__title {
  font-size: 10px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: rgb(var(--v-theme-primary));
}
.nc-calibration__chip {
  font-size: 9px !important;
  font-weight: 700;
}
.nc-countdown {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}
.nc-countdown__unit {
  flex: 1;
  text-align: center;
  padding: 8px;
  background: rgba(var(--v-theme-surface), 0.8);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 8px;
}
.nc-countdown__val {
  font-size: 18px;
  font-weight: 900;
  font-family: "JetBrains Mono Variable", monospace;
  line-height: 1;
  margin-bottom: 4px;
}
.nc-countdown__label {
  font-size: 8px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 1px;
  opacity: 0.4;
}

/* Footer */
.nc-footer {
  display: flex;
  justify-content: space-between;
  padding: 12px 20px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-top: 1px solid rgba(var(--v-border-color), 0.05);
}
.nc-footer__item {
  display: flex;
  align-items: center;
  font-size: 9px;
  font-family: "JetBrains Mono Variable", monospace;
  opacity: 0.4;
}
</style>

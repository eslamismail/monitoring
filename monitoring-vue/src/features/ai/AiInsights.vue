<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import axios from "@utils/axios";
import { formatHoursHuman } from "@utils/format";
import { useSocket } from "@composables/useSocket";

interface Prediction {
  predicted_hours: number;
  predicted_days: number;
  predicted_date?: string;
  predicted_users: number;
  status: "critical" | "warning" | "healthy" | "insufficient_data";
  solutions?: string[];
  based_on_data_days?: number;
  total_rows?: number;
  feature_importance?: {
    cpu: number;
    memory: number;
    disk: number;
    network: number;
  };
  confidence_score?: number;
  consecutive_anomalies?: number;
}

interface DeviceSpec {
  os_name: string | null;
  os_version: string | null;
  cpu_cores: number | null;
  ram_total_gb: number | null;
  storage_total_gb: number | null;
}

interface ServerPrediction {
  id: number;
  name: string;
  ip_address: string;
  status: string;
  device_group: string;
  spec: DeviceSpec | null;
  metrics: {
    cpu: string | number;
    memory: string | number;
  };
  prediction: Prediction | null;
}

const loading = ref(true);
const isRefreshing = ref(false);
const servers = ref<ServerPrediction[]>([]);
const trainingStates = ref<Record<number, boolean>>({});

const { on, join, connect } = useSocket();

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
    console.error("Failed to fetch AI predictions:", error);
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
        servers.value[index].prediction = data.prediction;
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
  join("ai_insights");
  on("ai_insights.updated", () => {
    // Refresh predictions in the background seamlessly when new data arrives
    fetchPredictions(true);
  });
});

const getStatusColor = (status: string | undefined) => {
  if (status === "critical") return "error";
  if (status === "warning") return "warning";
  if (status === "healthy") return "success";
  if (status === "insufficient_data") return "blue-grey";
  return "grey";
};

const getStatusText = (status: string | undefined) => {
  if (status === "critical") return "Action Required";
  if (status === "warning") return "Monitor Closely";
  if (status === "healthy") return "Stable";
  if (status === "insufficient_data") return "Gathering Data";
  return "Unknown";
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
  <div class="ai-insights-container">
    <div
      class="d-flex flex-column flex-sm-row align-start align-sm-center mb-6 gap-4"
    >
      <div class="d-flex align-center">
        <v-avatar
          color="primary"
          variant="tonal"
          rounded="lg"
          size="48"
          class="mr-4"
        >
          <v-icon size="30">mdi-brain</v-icon>
        </v-avatar>
        <div>
          <h1 class="text-h4 font-weight-bold tracking-tight">
            AI Insights Center
          </h1>
          <div class="text-subtitle-1 text-medium-emphasis">
            Real-time neural monitoring & system longevity forecasts.
          </div>
        </div>
      </div>
      <v-spacer class="d-none d-sm-block"></v-spacer>
      <v-btn
        color="primary"
        prepend-icon="mdi-refresh"
        :loading="loading || isRefreshing"
        @click="fetchPredictions"
        variant="flat"
        class="text-none px-6 w-100 w-sm-auto"
        rounded="xl"
      >
        Refresh Analysis
      </v-btn>
    </div>

    <!-- GLOBAL SUMMARY -->
    <v-row v-if="globalStats && !loading" class="mb-6">
      <v-col cols="12" sm="6" md="3">
        <div class="summary-card pa-4 rounded-xl d-flex align-center">
          <v-icon color="primary" class="mr-3" size="32">mdi-server</v-icon>
          <div>
            <div class="text-caption font-weight-bold grey--text">
              TOTAL NODES
            </div>
            <div class="text-h5 font-weight-black">{{ globalStats.total }}</div>
          </div>
        </div>
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <div
          class="summary-card pa-4 rounded-xl d-flex align-center border-l-4 border-error"
        >
          <v-icon color="error" class="mr-3" size="32"
            >mdi-alert-decagram</v-icon
          >
          <div>
            <div class="text-caption font-weight-bold grey--text">
              CRITICAL RISKS
            </div>
            <div class="text-h5 font-weight-black text-error">
              {{ globalStats.critical }}
            </div>
          </div>
        </div>
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <div class="summary-card pa-4 rounded-xl d-flex align-center">
          <v-icon color="success" class="mr-3" size="32"
            >mdi-shield-check</v-icon
          >
          <div>
            <div class="text-caption font-weight-bold grey--text">
              AVG. CONFIDENCE
            </div>
            <div class="text-h5 font-weight-black text-success">
              {{ globalStats.confidence }}%
            </div>
          </div>
        </div>
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <div class="summary-card pa-4 rounded-xl d-flex align-center">
          <v-icon color="warning" class="mr-3" size="32">mdi-pulse</v-icon>
          <div>
            <div class="text-caption font-weight-bold grey--text">
              PATTERN SHIFTS
            </div>
            <div class="text-h5 font-weight-black text-warning">
              {{ globalStats.anomalous }}
            </div>
          </div>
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
        class="animate-fade-in-up"
        :style="{ animationDelay: `${index * 100}ms` }"
      >
        <v-card
          class="premium-card rounded-xl overflow-hidden shadow-elegant"
          elevation="0"
        >
          <!-- PULSING STATUS INDICATOR -->
          <div
            class="neural-pulse-line"
            :class="`pulse-${getStatusColor(server.prediction?.status)}`"
            :style="{
              '--pulse-opacity':
                (server.prediction?.consecutive_anomalies || 0) > 0
                  ? '0.8'
                  : '0.4',
            }"
          ></div>

          <v-card-text class="pa-0 relative z-1">
            <!-- HEADER SECTION -->
            <div class="pa-6 pb-4">
              <div
                class="d-flex justify-space-between align-start mb-3"
                style="min-width: 0"
              >
                <div class="flex-grow-1 pr-4">
                  <div class="d-flex align-center mb-1">
                    <v-chip
                      size="x-small"
                      variant="tonal"
                      color="primary"
                      class="text-uppercase font-weight-black mr-2 px-2"
                    >
                      {{ server.device_group }}
                    </v-chip>
                    <v-chip
                      v-if="server.spec?.os_name"
                      size="x-small"
                      variant="flat"
                      color="primary"
                      class="text-uppercase font-weight-bold"
                    >
                      {{ server.spec.os_name }}
                    </v-chip>
                  </div>
                  <h2
                    class="text-h6 text-sm-h5 font-weight-black mb-1 letter-spacing-tight text-truncate"
                    :title="server.name"
                  >
                    {{ server.name }}
                    <v-tooltip
                      activator="parent"
                      location="top"
                      v-if="server.name.length > 20"
                    >
                      {{ server.name }}
                    </v-tooltip>
                  </h2>
                  <div
                    class="text-caption text-medium-emphasis d-flex align-center"
                  >
                    <v-icon size="14" class="mr-1">mdi-ip-network</v-icon>
                    <code>{{ server.ip_address }}</code>
                  </div>
                </div>

                <v-btn
                  variant="tonal"
                  icon
                  size="small"
                  color="primary"
                  :loading="trainingStates[server.id]"
                  @click="trainModel(server)"
                  class="neural-reset-btn flex-shrink-0"
                >
                  <v-tooltip activator="parent" location="top"
                    >Neural Reset (Recalibrate)</v-tooltip
                  >
                  <v-icon size="18">mdi-sync</v-icon>
                </v-btn>
              </div>

              <!-- SYSTEM BASELINE (HARDWARE) -->
              <div
                v-if="server.spec"
                class="system-baseline d-flex flex-wrap gap-3 justify-center mt-3 py-2 px-4 rounded-xl"
              >
                <div class="baseline-item">
                  <v-icon size="14">mdi-cpu-64-bit</v-icon>
                  <span>{{ server.spec.cpu_cores || "?" }}</span>
                </div>
                <div class="baseline-divider"></div>
                <div class="baseline-item">
                  <v-icon size="14">mdi-memory</v-icon>
                  <span
                    >{{
                      server.spec.ram_total_gb
                        ? Math.round(server.spec.ram_total_gb)
                        : "?"
                    }}G</span
                  >
                </div>
                <div class="baseline-divider"></div>
                <div class="baseline-item">
                  <v-icon size="14">mdi-harddisk</v-icon>
                  <span
                    >{{
                      server.spec.storage_total_gb
                        ? Math.round(server.spec.storage_total_gb)
                        : "?"
                    }}G</span
                  >
                </div>
              </div>
            </div>

            <!-- FORECAST & INSIGHTS CONTENT -->
            <div class="px-6 pb-6">
              <div
                v-if="
                  server.prediction &&
                  server.prediction.status !== 'insufficient_data'
                "
              >
                <!-- PRIMARY FORECAST HERO -->
                <div
                  class="prediction-hero rounded-xl pa-5 mb-5 position-relative overflow-hidden"
                  :class="`hero-status-${server.prediction.status}`"
                >
                  <div
                    class="d-flex align-center justify-space-between position-relative z-1"
                  >
                    <div>
                      <div
                        class="text-[10px] text-uppercase font-weight-black opacity-60 mb-1 d-flex align-center tracking-widest"
                      >
                        <v-icon size="12" class="mr-1">mdi-timer-sand</v-icon>
                        ESTIMATED LONGEVITY
                      </div>
                      <div
                        class="text-h4 text-sm-h3 font-weight-black letter-spacing-tighter d-flex align-baseline"
                      >
                        {{
                          formatHoursHuman(
                            server.prediction.predicted_hours,
                          ).split(" ")[0]
                        }}
                        <span
                          class="text-h6 font-weight-bold opacity-60 ml-1"
                          >{{
                            formatHoursHuman(
                              server.prediction.predicted_hours,
                            ).split(" ")[1]
                          }}</span
                        >
                      </div>
                      <div
                        v-if="server.prediction.predicted_date"
                        class="text-[11px] mt-1 font-weight-bold opacity-50 text-uppercase"
                      >
                        UNTIL
                        {{
                          new Date(
                            server.prediction.predicted_date,
                          ).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })
                        }}
                      </div>
                    </div>

                    <div class="text-right d-flex flex-column align-end">
                      <div class="trust-meter-outer mb-2">
                        <v-progress-circular
                          :model-value="
                            server.prediction?.confidence_score || 0
                          "
                          :color="getStatusColor(server.prediction.status)"
                          size="64"
                          width="5"
                          class="trust-meter"
                        >
                          <div class="d-flex flex-column align-center">
                            <span class="text-[16px] font-weight-black">{{
                              server.prediction?.confidence_score || 0
                            }}</span>
                            <span
                              class="text-[7px] font-weight-black opacity-60 mt-n1"
                              >TRUST</span
                            >
                          </div>
                        </v-progress-circular>
                        <div
                          class="trust-glow"
                          :class="`glow-${server.prediction.status}`"
                        ></div>
                      </div>
                      <v-chip
                        :color="getStatusColor(server.prediction.status)"
                        size="x-small"
                        variant="flat"
                        class="font-weight-black text-uppercase px-2"
                        elevation="2"
                      >
                        {{ getStatusText(server.prediction.status) }}
                      </v-chip>
                    </div>
                  </div>
                  <!-- STRESS GLOW -->
                  <div
                    class="stress-glow"
                    :class="{
                      'stress-active':
                        (server.prediction.consecutive_anomalies || 0) >= 1,
                      'stress-critical':
                        (server.prediction.consecutive_anomalies || 0) >= 2,
                    }"
                  ></div>
                </div>

                <!-- BALANCED STAT BLOCKS -->
                <v-row dense class="mb-5 mx-n1">
                  <v-col cols="12" sm="6" class="px-1 mb-2 mb-sm-0">
                    <div
                      class="stat-block pa-3 rounded-xl border-hover transition-all h-100"
                    >
                      <div
                        class="text-[9px] text-uppercase font-weight-black text-medium-emphasis mb-2 tracking-wider"
                      >
                        USER CAPACITY
                      </div>
                      <div class="d-flex align-center justify-center">
                        <v-icon
                          size="20"
                          class="mr-2"
                          :color="
                            server.prediction.predicted_users > 10
                              ? 'success'
                              : 'warning'
                          "
                          >mdi-account-group</v-icon
                        >
                        <span class="text-h5 font-weight-black">{{
                          server.prediction.predicted_users
                        }}</span>
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="12" sm="6" class="px-1">
                    <div
                      class="stat-block pa-3 rounded-xl border-hover transition-all h-100"
                    >
                      <div
                        class="text-[9px] text-uppercase font-weight-black text-medium-emphasis mb-2 tracking-wider"
                      >
                        NEURAL TRUST
                      </div>
                      <div class="d-flex align-center justify-center">
                        <v-icon
                          size="20"
                          class="mr-2"
                          :color="getStatusColor(server.prediction.status)"
                          >mdi-shield-check</v-icon
                        >
                        <span class="text-h5 font-weight-black"
                          >{{ server.prediction.confidence_score || 0 }}%</span
                        >
                      </div>
                    </div>
                  </v-col>
                </v-row>

                <!-- IMPACT ANALYSIS -->
                <div
                  v-if="server.prediction.feature_importance"
                  class="mb-6 pa-4 rounded-xl glass-inset"
                >
                  <div class="d-flex justify-space-between align-center mb-3">
                    <span
                      class="text-[10px] font-weight-black text-uppercase tracking-widest opacity-60"
                    >
                      Predictive Impact Profile
                    </span>
                  </div>
                  <v-row dense class="mx-n1">
                    <v-col
                      v-for="(val, key) in server.prediction.feature_importance"
                      :key="key"
                      cols="3"
                      class="px-1"
                    >
                      <div class="stat-bar-container">
                        <div
                          class="stat-bar"
                          :style="{ height: `${Math.max(val, 20)}%` }"
                          :class="`bar-${key}`"
                        ></div>
                        <span class="bar-label">{{
                          key.slice(0, 3).toUpperCase()
                        }}</span>
                        <div class="bar-value">{{ Math.round(val) }}%</div>
                      </div>
                    </v-col>
                  </v-row>
                </div>

                <!-- INTELLIGENCE FEED (SOLUTIONS) -->
                <div v-if="server.prediction.solutions?.length" class="mt-6">
                  <v-expansion-panels
                    flat
                    density="compact"
                    class="intelligence-panels"
                  >
                    <v-expansion-panel class="rounded-xl bg-transparent">
                      <v-expansion-panel-title class="px-3 py-2 min-height-0">
                        <template v-slot:default="{ expanded }">
                          <v-row no-gutters align="center" class="w-100">
                            <v-col cols="auto" class="mr-3">
                              <v-icon
                                :color="
                                  expanded ? 'primary' : 'medium-emphasis'
                                "
                                size="18"
                              >
                                {{
                                  expanded
                                    ? "mdi-brain-outline"
                                    : "mdi-lightbulb-outline"
                                }}
                              </v-icon>
                            </v-col>
                            <v-col>
                              <span
                                class="text-[10px] text-sm-[11px] font-weight-black tracking-widest text-uppercase"
                                :class="
                                  expanded
                                    ? 'text-primary'
                                    : 'text-medium-emphasis'
                                "
                              >
                                Neural Recommendations ({{
                                  server.prediction.solutions.length
                                }})
                              </span>
                            </v-col>
                            <v-col cols="auto">
                              <v-chip
                                v-if="!expanded"
                                size="x-small"
                                variant="tonal"
                                class="font-weight-black opacity-50"
                                style="font-size: 8px"
                                >VIEW FEED</v-chip
                              >
                            </v-col>
                          </v-row>
                        </template>
                      </v-expansion-panel-title>
                      <v-expansion-panel-text>
                        <div class="intelligence-list-container pa-2">
                          <ul class="intelligence-list">
                            <li
                              v-for="(s, i) in server.prediction.solutions"
                              :key="i"
                              class="intelligence-item mb-2"
                            >
                              <div class="d-flex align-start">
                                <v-icon
                                  size="14"
                                  color="primary"
                                  class="mr-2 mt-1"
                                  >mdi-arrow-right-bold-circle-outline</v-icon
                                >
                                <span
                                  class="text-caption text-medium-emphasis"
                                  >{{ s }}</span
                                >
                              </div>
                            </li>
                          </ul>
                        </div>
                      </v-expansion-panel-text>
                    </v-expansion-panel>
                  </v-expansion-panels>
                </div>
              </div>

              <!-- INSUFFICIENT DATA -->
              <div v-else class="pa-8 text-center glass-inset rounded-xl">
                <v-icon size="48" color="primary" class="mb-4 opacity-50"
                  >mdi-database-clock-outline</v-icon
                >
                <h3 class="text-subtitle-1 font-weight-black mb-1">
                  Analyzing Patterns
                </h3>
                <p class="text-caption text-medium-emphasis mb-0 leading-tight">
                  High-frequency metric collection active. Requires more history
                  to generate accuracy.
                </p>
              </div>

              <!-- FOOTER INFO -->
              <div
                class="mt-6 pt-4 border-t border-opacity-10 border-on-surface d-flex align-center justify-space-between"
              >
                <div
                  class="text-[10px] text-medium-emphasis d-flex align-center"
                >
                  <v-icon size="12" class="mr-1">mdi-history</v-icon>
                  Updated {{ server.prediction?.based_on_data_days ?? 0 }}d
                  trend
                </div>
                <div class="text-[10px] text-medium-emphasis">
                  {{ server.prediction?.total_rows?.toLocaleString() }} points
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" v-if="servers.length === 0">
        <v-empty-state
          icon="mdi-brain-off"
          title="Establishing Neural Link"
          text="Awaiting initial metric pulse from servers to begin AI baseline analysis."
          class="glass-effect rounded-xl py-12"
        ></v-empty-state>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.ai-insights-container {
  max-width: 1400px;
  margin: 0 auto;
}

.letter-spacing-tight {
  letter-spacing: -0.5px !important;
}
.letter-spacing-tighter {
  letter-spacing: -1.5px !important;
}

.animate-fade-in-up {
  opacity: 0;
  animation: fadeInUp 0.6s cubic-bezier(0.23, 1, 0.32, 1) forwards;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.premium-card {
  background: linear-gradient(
    165deg,
    rgba(var(--v-theme-surface), 0.9) 0%,
    rgba(var(--v-theme-surface), 0.7) 100%
  ) !important;
  backdrop-filter: blur(50px) saturate(200%);
  -webkit-backdrop-filter: blur(50px) saturate(200%);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  transition: all 0.6s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}

.premium-card::before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.05) 0%,
    transparent 100%
  );
  pointer-events: none;
}

.premium-card:hover {
  transform: translateY(-12px) scale(1.02);
  box-shadow: 0 50px 100px -20px rgba(0, 0, 0, 0.5) !important;
  border-color: rgba(var(--v-theme-primary), 0.4);
}

.prediction-hero {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  box-shadow: inset 0 20px 40px -10px rgba(0, 0, 0, 0.03);
  transition: all 0.5s ease;
}

.hero-status-success {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-success), 0.08) 0%,
    transparent 100%
  );
  border-color: rgba(var(--v-theme-success), 0.2);
}
.hero-status-warning {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-warning), 0.08) 0%,
    transparent 100%
  );
  border-color: rgba(var(--v-theme-warning), 0.2);
}
.hero-status-critical {
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-error), 0.08) 0%,
    transparent 100%
  );
  border-color: rgba(var(--v-theme-error), 0.2);
}

.stat-block {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  text-align: center;
  transition: all 0.3s ease;
}

.stat-block:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-primary), 0.2);
  transform: translateY(-2px);
}

.stat-bar-container {
  height: 80px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-radius: 12px;
  padding: 8px 4px;
  transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  border: 1px solid transparent;
  overflow: hidden; /* Keep this from original */
}

.stat-bar-container::after {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    180deg,
    transparent 0%,
    rgba(var(--v-theme-primary), 0.05) 100%
  );
  opacity: 0;
  transition: opacity 0.3s ease;
}

.stat-bar-container:hover::after {
  opacity: 1;
}

.stat-bar-container:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-color: rgba(var(--v-theme-on-surface), 0.05);
  transform: scale(1.05);
}

.neural-reset-btn {
  border-radius: 50% !important;
  width: 32px !important;
  height: 32px !important;
  min-width: 32px !important;
  background: rgba(var(--v-theme-primary), 0.1) !important;
  transition: all 0.3s ease;
}

.neural-reset-btn:hover {
  background: rgba(var(--v-theme-primary), 0.2) !important;
  transform: rotate(30deg);
}

.stat-bar {
  width: 100%;
  border-radius: 4px;
  max-width: 12px;
  min-height: 8px; /* Keep this from original */
  transition: height 1s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  z-index: 1;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.2));
}

.stat-bar-container:hover .stat-bar {
  filter: brightness(1.2);
  box-shadow: 0 0 15px currentColor;
}

.bar-cpu {
  background: linear-gradient(to top, #6366f1, #a855f7);
}
.bar-memory {
  background: linear-gradient(to top, #ec4899, #f43f5e);
}
.bar-disk {
  background: linear-gradient(to top, #f59e0b, #eab308);
}
.bar-network {
  background: linear-gradient(to top, #10b981, #34d399);
}

.bar-label {
  font-size: 8px;
  font-weight: 900;
  opacity: 0.5;
  margin-top: 6px;
  letter-spacing: 0.5px;
  position: relative;
  z-index: 1;
}

.bar-value {
  font-size: 9px;
  font-weight: 900;
  font-family: "JetBrains Mono", monospace;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.neural-pulse-line {
  height: 3px;
  width: 100%;
  position: relative;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.neural-pulse-line::after {
  content: "";
  position: absolute;
  inset: 0;
  opacity: var(--pulse-opacity, 0.4);
  background: currentColor;
  box-shadow: 0 0 20px currentColor;
}

.pulse-success {
  color: rgb(var(--v-theme-success));
}
.pulse-warning {
  color: rgb(var(--v-theme-warning));
}
.pulse-error {
  color: rgb(var(--v-theme-error));
}
.pulse-blue-grey {
  color: rgb(var(--v-theme-blue-grey));
}

.system-baseline {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  font-size: 11px;
  font-weight: 900;
  color: rgba(var(--v-theme-on-surface), 0.8);
  backdrop-filter: blur(10px);
}

.baseline-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.baseline-divider {
  width: 1px;
  height: 12px;
  background: rgba(var(--v-theme-on-surface), 0.15);
  align-self: center;
}

.trust-meter-outer {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.trust-glow {
  position: absolute;
  inset: -15px;
  background: radial-gradient(circle, currentColor 0%, transparent 70%);
  opacity: 0.2;
  filter: blur(12px);
  border-radius: 50%;
  pointer-events: none;
}

.stress-glow {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 1s ease;
  background: radial-gradient(
    circle at 70% 50%,
    rgba(var(--v-theme-warning), 0.15) 0%,
    transparent 70%
  );
}

.stress-active {
  opacity: 1;
  animation: stressPulse 3s infinite ease-in-out;
}

.stress-critical {
  background: radial-gradient(
    circle at 70% 50%,
    rgba(var(--v-theme-error), 0.3) 0%,
    transparent 70%
  );
  animation: stressPulse 1.5s infinite ease-in-out;
}

@keyframes stressPulse {
  0%,
  100% {
    opacity: 0.4;
    transform: scale(1);
  }
  50% {
    opacity: 0.8;
    transform: scale(1.05);
  }
}

.console-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.intelligence-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.intelligence-item {
  position: relative;
  transition: all 0.2s ease;
}

.summary-card {
  background: rgba(var(--v-theme-surface), 0.6);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
  transition: all 0.3s ease;
}

.summary-card:hover {
  background: rgba(var(--v-theme-surface), 0.8);
  transform: translateY(-2px);
  border-color: rgba(var(--v-theme-primary), 0.2);
}

.anomaly-alert {
  background: rgba(var(--v-theme-warning), 0.08);
  border: 1px solid rgba(var(--v-theme-warning), 0.2);
}

.bounce-icon {
  animation: bounce 2s infinite;
}

@keyframes bounce {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.8;
  }
  50% {
    transform: scale(1.1);
    opacity: 1;
  }
}

.glass-inset {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.03);
}

.border-hover:hover {
  border-color: rgba(var(--v-theme-primary), 0.3);
  background: rgba(var(--v-theme-primary), 0.02);
}

.transition-all {
  transition: all 0.3s ease;
}

.stat-bar-container {
  height: 80px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 12px;
  padding: 8px 4px;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
}

.stat-bar-container::after {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    180deg,
    transparent 0%,
    rgba(var(--v-theme-primary), 0.05) 100%
  );
  opacity: 0;
  transition: opacity 0.3s ease;
}

.stat-bar-container:hover::after {
  opacity: 1;
}

.stat-bar-container:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  transform: scale(1.02);
}

.neural-reset-btn {
  border-radius: 50% !important;
  width: 32px !important;
  height: 32px !important;
  min-width: 32px !important;
  background: rgba(var(--v-theme-primary), 0.1) !important;
  transition: all 0.3s ease;
}

.neural-reset-btn:hover {
  background: rgba(var(--v-theme-primary), 0.2) !important;
  transform: rotate(30deg);
}

.stat-bar {
  width: 8px;
  border-radius: 4px;
  min-height: 8px;
  transition: height 1.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  position: relative;
  z-index: 1;
}

.stat-bar-container:hover .stat-bar {
  filter: brightness(1.2);
  box-shadow: 0 0 15px currentColor;
}

.bar-cpu {
  background: linear-gradient(
    180deg,
    rgb(var(--v-theme-primary)) 0%,
    rgba(var(--v-theme-primary), 0.6) 100%
  );
  box-shadow: 0 4px 10px rgba(var(--v-theme-primary), 0.3);
}
.bar-memory {
  background: linear-gradient(
    180deg,
    rgb(var(--v-theme-info)) 0%,
    rgba(var(--v-theme-info), 0.6) 100%
  );
  box-shadow: 0 4px 10px rgba(var(--v-theme-info), 0.3);
}
.bar-disk {
  background: linear-gradient(
    180deg,
    rgb(var(--v-theme-warning)) 0%,
    rgba(var(--v-theme-warning), 0.6) 100%
  );
  box-shadow: 0 4px 10px rgba(var(--v-theme-warning), 0.3);
}
.bar-network {
  background: linear-gradient(
    180deg,
    rgb(var(--v-theme-secondary)) 0%,
    rgba(var(--v-theme-secondary), 0.6) 100%
  );
  box-shadow: 0 4px 10px rgba(var(--v-theme-secondary), 0.3);
}

.console-title {
  font-size: 8px;
  color: rgba(var(--v-theme-primary), 0.6);
  letter-spacing: 1.5px;
  font-family: "JetBrains Mono", monospace;
  text-shadow: 0 0 5px rgba(var(--v-theme-primary), 0.3);
}

.live-indicator {
  font-size: 7px;
  font-weight: 900;
  color: rgb(var(--v-theme-success));
  font-family: "JetBrains Mono", monospace;
  display: flex;
  align-items: center;
  letter-spacing: 0.5px;
  background: rgba(var(--v-theme-success), 0.1);
  padding: 1px 4px;
  border-radius: 4px;
}

.indicator-dot {
  width: 4px;
  height: 4px;
  background: currentColor;
  border-radius: 50%;
  margin-right: 4px;
  animation: blink 1s infinite;
}

@keyframes blink {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.3;
    transform: scale(0.8);
  }
}

.console-meta {
  font-family: "JetBrains Mono", monospace;
  letter-spacing: 1px;
}

.bar-label {
  font-size: 8px;
  font-weight: 900;
  opacity: 0.6;
  letter-spacing: 0.5px;
  position: relative;
  z-index: 1;
}

.gap-4 {
  gap: 16px;
}
.gap-2 {
  gap: 8px;
}

.transparent-panels :deep(.v-expansion-panel-text__wrapper) {
  padding: 0 8px 8px 8px;
}

.shadow-elegant {
  box-shadow:
    0 15px 35px -5px rgba(0, 0, 0, 0.1),
    0 5px 15px -5px rgba(0, 0, 0, 0.05) !important;
}

.z-1 {
  z-index: 1;
}
</style>

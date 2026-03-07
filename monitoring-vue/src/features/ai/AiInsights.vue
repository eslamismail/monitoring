<script setup lang="ts">
import { ref, onMounted } from "vue";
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

const getStatusIcon = (status: string | undefined) => {
  if (status === "critical") return "mdi-alert-octagon";
  if (status === "warning") return "mdi-alert";
  if (status === "healthy") return "mdi-check-circle";
  if (status === "insufficient_data") return "mdi-database-clock";
  return "mdi-help-circle";
};

const getStatusText = (status: string | undefined) => {
  if (status === "critical") return "Action Required";
  if (status === "warning") return "Monitor Closely";
  if (status === "healthy") return "Stable";
  if (status === "insufficient_data") return "Gathering Data";
  return "Unknown";
};
</script>

<template>
  <div class="ai-insights-container">
    <div class="d-flex align-center mb-6">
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
        <h1 class="text-h4 font-weight-bold tracking-tight">AI Insights</h1>
        <div class="text-subtitle-1 text-medium-emphasis">
          Machine Learning predictions for server health and capacity.
        </div>
      </div>
      <v-spacer></v-spacer>
      <v-btn
        color="primary"
        prepend-icon="mdi-refresh"
        :loading="loading"
        @click="fetchPredictions"
        variant="flat"
        class="text-none"
      >
        Refresh Analysis
      </v-btn>
    </div>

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
      <v-col cols="12" md="6" lg="4" v-for="server in servers" :key="server.id">
        <v-card
          class="premium-card rounded-xl overflow-hidden glass-effect"
          elevation="0"
        >
          <div
            class="card-glow"
            :class="`glow-${server.prediction?.status || 'unknown'}`"
          ></div>

          <v-card-text class="pa-6 position-relative z-1">
            <div class="d-flex justify-space-between align-start mb-4">
              <div>
                <div
                  class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-1"
                >
                  {{ server.device_group }}
                  <v-icon size="12" class="mx-1" v-if="server.spec?.os_name"
                    >mdi-circle-small</v-icon
                  >
                  <span v-if="server.spec?.os_name" class="text-primary">{{
                    server.spec.os_name
                  }}</span>
                </div>
                <div class="text-h6 font-weight-bold mb-1">
                  {{ server.name }}
                </div>
                <div
                  class="text-body-2 text-medium-emphasis d-flex align-center"
                >
                  <v-icon size="14" class="mr-1">mdi-ip-network</v-icon>
                  {{ server.ip_address }}
                </div>
              </div>
              <v-chip
                :color="getStatusColor(server.prediction?.status)"
                size="small"
                variant="flat"
                class="font-weight-bold px-3"
              >
                <v-icon start size="14">{{
                  getStatusIcon(server.prediction?.status)
                }}</v-icon>
                {{ getStatusText(server.prediction?.status) }}
              </v-chip>
            </div>

            <!-- HARDWARE SPECS -->
            <div
              class="hardware-specs pt-2 pb-3 px-3 rounded-lg mb-4"
              v-if="server.spec"
            >
              <v-row dense align="center">
                <v-col
                  cols="4"
                  class="d-flex align-center text-caption font-weight-medium"
                >
                  <v-icon size="14" class="mr-1 text-medium-emphasis"
                    >mdi-cpu-64-bit</v-icon
                  >
                  {{ server.spec.cpu_cores || "?" }} Cores
                </v-col>
                <v-col
                  cols="4"
                  class="d-flex align-center text-caption font-weight-medium"
                >
                  <v-icon size="14" class="mr-1 text-medium-emphasis"
                    >mdi-memory</v-icon
                  >
                  {{
                    server.spec.ram_total_gb
                      ? Number(server.spec.ram_total_gb).toFixed(0)
                      : "?"
                  }}
                  GB RAM
                </v-col>
                <v-col
                  cols="4"
                  class="d-flex align-center text-caption font-weight-medium"
                >
                  <v-icon size="14" class="mr-1 text-medium-emphasis"
                    >mdi-harddisk</v-icon
                  >
                  {{
                    server.spec.storage_total_gb
                      ? Number(server.spec.storage_total_gb).toFixed(0)
                      : "?"
                  }}
                  GB DISK
                </v-col>
              </v-row>
            </div>

            <v-divider class="my-4" opacity="0.1" v-else></v-divider>

            <v-row class="mb-4 text-center">
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis mb-1">
                  CPU Load
                </div>
                <div class="font-weight-black text-body-1">
                  {{ server.metrics.cpu }}%
                </div>
              </v-col>
              <v-col cols="6" class="border-s">
                <div class="text-caption text-medium-emphasis mb-1">
                  RAM Load
                </div>
                <div class="font-weight-black text-body-1">
                  {{ server.metrics.memory }}%
                </div>
              </v-col>
            </v-row>

            <div
              v-if="
                server.prediction &&
                server.prediction.status !== 'insufficient_data'
              "
            >
              <div
                class="prediction-box rounded-lg pa-4 mb-3 d-flex align-center justify-space-between"
              >
                <div>
                  <div
                    class="text-caption text-uppercase font-weight-bold text-medium-emphasis mb-1 d-flex align-center"
                  >
                    <v-icon size="14" class="mr-1" color="primary"
                      >mdi-timer-sand</v-icon
                    >
                    Est. Time Online
                  </div>
                  <div
                    class="text-h4 font-weight-black tracking-tighter"
                    :class="`text-${getStatusColor(server.prediction.status)}`"
                  >
                    {{ formatHoursHuman(server.prediction.predicted_hours) }}
                  </div>
                  <div
                    v-if="server.prediction.predicted_date"
                    class="text-caption mt-1 font-weight-medium text-medium-emphasis"
                  >
                    {{
                      new Date(server.prediction.predicted_date).toLocaleString(
                        undefined,
                        {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        },
                      )
                    }}
                  </div>
                </div>

                <v-progress-circular
                  :model-value="
                    (server.prediction.predicted_hours / 1000) * 100 > 100
                      ? 100
                      : (server.prediction.predicted_hours / 1000) * 100
                  "
                  :color="getStatusColor(server.prediction.status)"
                  size="64"
                  width="8"
                >
                  <span class="text-caption font-weight-bold"
                    >{{ server.prediction.predicted_days }}d</span
                  >
                </v-progress-circular>
              </div>

              <div class="prediction-box rounded-lg pa-3 d-flex align-center">
                <v-icon
                  size="24"
                  class="mr-3"
                  :color="
                    server.prediction.predicted_users > 10
                      ? 'success'
                      : 'warning'
                  "
                  >mdi-account-group</v-icon
                >
                <div>
                  <div
                    class="text-caption text-uppercase font-weight-bold text-medium-emphasis"
                  >
                    Est. User Capacity
                  </div>
                  <div
                    class="text-body-1 font-weight-black tracking-tighter"
                    :class="
                      server.prediction.predicted_users > 10
                        ? 'text-success'
                        : 'text-warning'
                    "
                  >
                    {{ server.prediction.predicted_users }} Concurrent Users
                  </div>
                </div>
              </div>

              <!-- Solutions for Critical/Warning status -->
              <div
                v-if="
                  server.prediction.solutions &&
                  server.prediction.solutions.length > 0
                "
                class="solutions-box rounded-lg pa-4 mt-4"
              >
                <div
                  class="text-caption font-weight-bold text-uppercase d-flex align-center mb-2"
                  :class="
                    server.prediction.status === 'critical'
                      ? 'text-error'
                      : 'text-warning'
                  "
                >
                  <v-icon size="16" class="mr-2">mdi-lightbulb-auto</v-icon>
                  Recommended Actions
                </div>
                <div
                  v-for="(solution, idx) in server.prediction.solutions"
                  :key="idx"
                  class="text-caption d-flex align-start mb-1"
                >
                  <v-icon size="12" class="mr-2 mt-1" color="medium-emphasis"
                    >mdi-circle-small</v-icon
                  >
                  <span>{{ solution }}</span>
                </div>
              </div>

              <!-- Impact Analysis (Feature Importance) -->
              <div v-if="server.prediction.feature_importance" class="mt-4">
                <div
                  class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2"
                >
                  Impact Analysis
                </div>
                <v-row dense>
                  <v-col cols="3">
                    <div class="text-center">
                      <div
                        class="text-[10px] text-uppercase text-medium-emphasis"
                      >
                        CPU
                      </div>
                      <v-progress-linear
                        :model-value="server.prediction.feature_importance.cpu"
                        color="primary"
                        height="4"
                        rounded
                      ></v-progress-linear>
                      <div class="text-caption font-weight-bold">
                        {{ server.prediction.feature_importance.cpu }}%
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="3">
                    <div class="text-center">
                      <div
                        class="text-[10px] text-uppercase text-medium-emphasis"
                      >
                        RAM
                      </div>
                      <v-progress-linear
                        :model-value="
                          server.prediction.feature_importance.memory
                        "
                        color="info"
                        height="4"
                        rounded
                      ></v-progress-linear>
                      <div class="text-caption font-weight-bold">
                        {{ server.prediction.feature_importance.memory }}%
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="3">
                    <div class="text-center">
                      <div
                        class="text-[10px] text-uppercase text-medium-emphasis"
                      >
                        Disk
                      </div>
                      <v-progress-linear
                        :model-value="server.prediction.feature_importance.disk"
                        color="warning"
                        height="4"
                        rounded
                      ></v-progress-linear>
                      <div class="text-caption font-weight-bold">
                        {{ server.prediction.feature_importance.disk }}%
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="3">
                    <div class="text-center">
                      <div
                        class="text-[10px] text-uppercase text-medium-emphasis"
                      >
                        Network
                      </div>
                      <v-progress-linear
                        :model-value="
                          server.prediction.feature_importance.network
                        "
                        color="secondary"
                        height="4"
                        rounded
                      ></v-progress-linear>
                      <div class="text-caption font-weight-bold">
                        {{ server.prediction.feature_importance.network }}%
                      </div>
                    </div>
                  </v-col>
                </v-row>
              </div>

              <v-divider class="my-4" opacity="0.1"></v-divider>
              <div class="text-caption text-medium-emphasis text-center">
                <v-icon size="12" class="mr-1 mb-1">mdi-history</v-icon>
                Predictions based on the last
                <span class="font-weight-bold text-primary">{{
                  server.prediction.based_on_data_days ?? 0
                }}</span>
                days of data and
                {{ server.prediction.total_rows?.toLocaleString() }} data
                points.
              </div>
            </div>

            <div v-else class="prediction-box rounded-lg pa-8 text-center">
              <v-icon size="40" class="mb-4" color="blue-grey-lighten-3"
                >mdi-database-clock-outline</v-icon
              >
              <div
                class="text-body-2 font-weight-bold text-medium-emphasis mb-1"
              >
                Insufficient Data
              </div>
              <div class="text-caption text-medium-emphasis">
                Needs at least 5 data points to run AI forecast. High-frequency
                collection is recommended.
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" v-if="servers.length === 0">
        <v-empty-state
          icon="mdi-server-network-off"
          title="No Server Data Available"
          text="Wait for the system to collect metrics from your devices to run predictions."
        ></v-empty-state>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.tracking-tight {
  letter-spacing: -0.025em !important;
}
.tracking-tighter {
  letter-spacing: -0.05em !important;
}

.hardware-specs {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
}

.premium-card {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgba(var(--v-theme-surface), 0.6) !important;
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  transition:
    transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275),
    box-shadow 0.3s ease;
  position: relative;
}

.premium-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 12px 24px rgba(0, 0, 0, 0.12) !important;
  border-color: rgba(var(--v-theme-primary), 0.3);
}

.card-glow {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 4px;
  opacity: 0.7;
}

.glow-critical {
  background: linear-gradient(
    90deg,
    transparent,
    rgb(var(--v-theme-error)),
    transparent
  );
  box-shadow: 0 0 15px rgb(var(--v-theme-error));
}
.glow-warning {
  background: linear-gradient(
    90deg,
    transparent,
    rgb(var(--v-theme-warning)),
    transparent
  );
  box-shadow: 0 0 15px rgb(var(--v-theme-warning));
}
.glow-healthy {
  background: linear-gradient(
    90deg,
    transparent,
    rgb(var(--v-theme-success)),
    transparent
  );
  box-shadow: 0 0 15px rgb(var(--v-theme-success));
}
.glow-unknown {
  background: linear-gradient(90deg, transparent, grey, transparent);
}

.prediction-box {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.solutions-box {
  background: rgba(var(--v-theme-primary), 0.05);
  border: 1px solid rgba(var(--v-theme-primary), 0.1);
}

.z-1 {
  z-index: 1;
}
</style>

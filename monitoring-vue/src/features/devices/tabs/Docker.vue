<script setup>
import { ref, onMounted, inject, computed, watch } from "vue";
import axios from "@utils/axios";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useSocket } from "@composables/useSocket";
import { useDeviceStatus } from "@composables/useDeviceStatus";

const { device } = inject("deviceContext");
const containers = ref([]);
const loading = ref(true);
const actionLoading = ref(null);
const error = ref(null);
const searchQuery = ref("");
const confirmData = ref({
  show: false,
  action: null,
  container: null,
  loading: false,
});
const logsDialog = ref({
  show: false,
  container: null,
  content: "",
  loading: false,
});
const execDialog = ref({
  show: false,
  container: null,
  command: "",
  result: "",
  cwd: "/",
  loading: false,
});

const { on, join, leave } = useSocket();
const { getMetricColor } = useDeviceStatus();

const fetchMetrics = async () => {
  if (!device.value?.id) return;
  try {
    const res = await axios.get(`/devices/${device.value.id}/docker/metrics`);
    updateContainers(res.data || []);
    error.value = null;
  } catch (err) {
    error.value =
      err.response?.data?.message || "Failed to fetch Docker metrics";
  } finally {
    loading.value = false;
  }
};

const fetchLogs = async (container) => {
  logsDialog.value = { show: true, container, content: "", loading: true };
  try {
    const res = await axios.get(
      `/devices/${device.value.id}/docker/${container.id}/logs`,
    );
    logsDialog.value.content = res.data.logs || "No logs found.";
  } catch (err) {
    logsDialog.value.content = `Error: ${err.response?.data?.message || err.message}`;
  } finally {
    logsDialog.value.loading = false;
  }
};

const updateContainers = (newData) => {
  if (JSON.stringify(newData) !== JSON.stringify(containers.value)) {
    containers.value = newData;
  }
};

const handleStatusChange = ({ containerId, status }) => {
  const container = containers.value.find((c) => c.id === containerId);
  if (container) {
    container.state = status;
  }
};

const filteredContainers = computed(() => {
  let result = containers.value;
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    result = result.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q),
    );
  }
  return result;
});

const stats = computed(() => {
  const total = containers.value.length;
  return {
    total,
    running: containers.value.filter((c) => c.state === "running").length,
    stopped: containers.value.filter((c) =>
      ["stopped", "exited", "dead"].includes(c.state),
    ).length,
    avgCpu:
      containers.value.reduce((acc, c) => acc + (c.cpu_percent || 0), 0) /
      (total || 1),
    avgMem:
      containers.value.reduce((acc, c) => acc + (c.memory_percent || 0), 0) /
      (total || 1),
  };
});

const parseStatusColor = (state) => {
  if (state === "running") return "success";
  if (["stopped", "exited", "dead"].includes(state)) return "error";
  return "warning";
};

const executeAction = async () => {
  const { action, container } = confirmData.value;
  if (!container) return;
  confirmData.value.loading = true;
  actionLoading.value = container.id;
  const previousState = container.state;
  const optimisticStatus =
    action === "start"
      ? "running"
      : action === "stop"
        ? "stopped"
        : "restarting";
  container.state = optimisticStatus;

  try {
    await axios.post(
      `/devices/${device.value.id}/docker/${container.id}/${action}`,
    );
    confirmData.value.show = false;
  } catch (err) {
    container.state = previousState;
    error.value = `Failed to ${action}: ${err.message}`;
  } finally {
    actionLoading.value = null;
    confirmData.value.loading = false;
  }
};

const formatBytes = (bytes) => {
  if (!bytes) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

const formatPorts = (ports) => {
  if (!ports) return "--";
  // 0.0.0.0:8080->80/tcp, :::8080->80/tcp -> 8080:80
  return ports
    .split(",")
    .map((p) => {
      const match = p.match(/:(\d+)->(\d+)\//);
      if (match) return `${match[1]}:${match[2]}`;
      return p.trim();
    })
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(", ");
};

onMounted(() => {
  fetchMetrics();

  on("docker_metrics_update", (data) => {
    if (device.value?.id && String(data.device_id) === String(device.value.id)) {
      updateContainers(data.containers);
    }
  });

  on("container:status_changed", (data) => {
    if (device.value?.id && String(data.deviceId) === String(device.value.id)) {
      handleStatusChange(data);
    }
  });

  watch(
    () => device.value?.id,
    (devId, oldId) => {
      // Leave the previous device's room so its events stop arriving
      if (oldId && oldId !== devId) {
        leave(`room:device:${oldId}:live`);
      }
      if (devId) {
        join(`room:device:${devId}:live`);
      }
    },
    { immediate: true },
  );
});
</script>

<template>
  <div class="docker-tab">
    <!-- Toolbar -->
    <div class="ov-toolbar">
      <span class="ov-toolbar__title">
        <v-icon size="15" class="mr-1">mdi-docker</v-icon>
        Container Management
      </span>
      <div class="d-flex align-center gap-2">
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="loading"
          @click="fetchMetrics"
        >
          <v-icon start size="13">mdi-refresh</v-icon>Refresh
        </v-btn>
      </div>
    </div>

    <!-- Aggregate Stats (System grid style) -->
    <div class="metric-card mb-6">
      <div class="custom-grid">
        <div class="custom-tile">
          <div class="custom-tile__label">Total</div>
          <div class="custom-tile__value">{{ stats.total }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Running</div>
          <div class="custom-tile__value text-success">{{ stats.running }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Stopped</div>
          <div class="custom-tile__value text-error">{{ stats.stopped }}</div>
        </div>
        <div class="custom-tile">
          <div class="custom-tile__label">Avg CPU</div>
          <div class="custom-tile__value">{{ stats.avgCpu.toFixed(1) }}%</div>
        </div>
      </div>
    </div>

    <!-- Search / Filter -->
    <v-text-field
      v-model="searchQuery"
      prepend-inner-icon="mdi-magnify"
      placeholder="Search containers by name or image..."
      variant="outlined"
      density="comfortable"
      rounded="lg"
      class="mb-6 search-field"
      hide-details
    ></v-text-field>

    <!-- Error Banner -->
    <v-alert
      v-if="error"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-6 rounded-lg text-xs"
      closable
      @click:close="error = null"
    >
      {{ error }}
    </v-alert>

    <!-- Empty State -->
    <div
      v-if="!loading && containers.length === 0"
      class="metric-card__empty py-16"
    >
      <v-icon size="48" class="mb-4 opacity-20">mdi-docker</v-icon>
      <div class="text-h6 font-weight-bold opacity-60">No Containers Found</div>
      <p class="text-caption opacity-40 max-w-xs mx-auto">
        Docker engine is running but no containers were detected or we couldn't
        fetch them via the current protocol.
      </p>
    </div>

    <!-- Container Grid -->
    <v-row class="container-grid">
      <v-col
        v-for="c in filteredContainers"
        :key="c.id"
        cols="12"
        md="6"
        lg="4"
      >
        <div class="metric-card h-100 container-item relative">
          <!-- Card Header (matching overview header) -->
          <div class="metric-card__header d-flex align-center">
            <div
              class="metric-card__icon"
              :class="`metric-card__icon--${c.state === 'running' ? 'cpu' : 'memory'}`"
            >
              <v-icon size="14">mdi-docker</v-icon>
            </div>
            <div class="flex-grow-1 min-width-0">
              <div class="metric-card__label truncate" :title="c.image">
                {{ c.image }}
              </div>
              <div
                class="metric-card__value text-truncate d-block"
                :title="c.name.replace(/^\//, '')"
              >
                {{ c.name.replace(/^\//, "") }}
              </div>
            </div>
            <span
              class="inc-row__badge ml-2"
              :class="`inc-row__badge--${c.state === 'running' ? 'resolved' : 'open'}`"
            >
              {{ c.state }}
            </span>
          </div>

          <!-- Status / Uptime -->
          <div
            class="px-5 py-2 border-bottom d-flex align-center gap-2"
            style="background: rgba(var(--v-theme-on-surface), 0.015)"
          >
            <v-icon size="12" class="opacity-50">mdi-clock-outline</v-icon>
            <span
              style="
                font-size: 0.65rem;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                color: rgba(var(--v-theme-on-surface), 0.35);
              "
              >Status:</span
            >
            <span
              style="
                font-size: 0.75rem;
                font-weight: 600;
                color: rgba(var(--v-theme-on-surface), 0.7);
              "
              >{{ c.status }}</span
            >
          </div>

          <!-- Progress Bars (Overview style) -->
          <div class="px-5 py-4 border-bottom">
            <div class="mb-4">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="custom-tile__label mb-0">CPU Load</span>
                <span
                  class="text-xs font-weight-bold"
                  :class="`text-${getMetricColor(c.cpu_percent)}`"
                >
                  {{
                    c.cpu_percent !== null
                      ? c.cpu_percent.toFixed(1) + "%"
                      : "--"
                  }}
                </span>
              </div>
              <div class="metric-card__bar">
                <div
                  class="metric-card__bar-fill"
                  :class="`metric-card__bar-fill--${getMetricColor(c.cpu_percent)}`"
                  :style="{ width: `${Math.min(c.cpu_percent || 0, 100)}%` }"
                ></div>
              </div>
            </div>

            <div class="mb-1">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="custom-tile__label mb-0">Memory Usage</span>
                <span
                  class="text-xs font-weight-bold"
                  :class="`text-${getMetricColor(c.memory_percent)}`"
                >
                  {{ c.memory_usage || "--" }}
                </span>
              </div>
              <div class="metric-card__bar">
                <div
                  class="metric-card__bar-fill"
                  :class="`metric-card__bar-fill--${getMetricColor(c.memory_percent)}`"
                  :style="{ width: `${Math.min(c.memory_percent || 0, 100)}%` }"
                ></div>
              </div>
              <div class="text-right mt-1">
                <span
                  class="custom-tile__unit text-[9px] uppercase tracking-tighter"
                  >{{
                    c.memory_percent !== null
                      ? c.memory_percent.toFixed(1) + "%"
                      : "0%"
                  }}</span
                >
              </div>
            </div>
          </div>

          <!-- Network & ID (Partition style grid) -->
          <div class="disk-grid">
            <div
              class="disk-partition py-2 px-4 d-flex justify-space-between align-center"
            >
              <span class="disk-partition__name">
                <v-icon size="10" class="mr-1">mdi-arrow-down</v-icon>RX
              </span>
              <span class="disk-partition__space opacity-80 font-weight-bold">{{
                formatBytes(c.network_rx)
              }}</span>
            </div>
            <div
              class="disk-partition py-2 px-4 d-flex justify-space-between align-center border-left"
            >
              <span class="disk-partition__name">
                <v-icon size="10" class="mr-1">mdi-arrow-up</v-icon>TX
              </span>
              <span class="disk-partition__space opacity-80 font-weight-bold">{{
                formatBytes(c.network_tx)
              }}</span>
            </div>
          </div>

          <!-- Internal Network & Ports -->
          <div
            class="px-5 py-3 border-bottom d-flex flex-column gap-1"
            style="background: rgba(var(--v-theme-on-surface), 0.005)"
          >
            <div class="d-flex justify-space-between align-center">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Container ID</span
              >
              <span
                class="text-xs font-mono font-weight-bold opacity-70 d-flex align-center gap-1"
              >
                {{ c.id.substring(0, 12) }}
                <v-icon
                  size="10"
                  class="cursor-pointer hover:opacity-100 opacity-30"
                  @click="navigator.clipboard.writeText(c.id)"
                  >mdi-content-copy</v-icon
                >
              </span>
            </div>
            <div class="d-flex justify-space-between align-center">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Internal IP</span
              >
              <span class="text-xs font-weight-bold opacity-70">
                {{ c.internal_ip || "--" }}{{ c.subnet }}
              </span>
            </div>
            <div class="d-flex justify-space-between align-center">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Gateway</span
              >
              <span class="text-xs font-weight-bold opacity-70">
                {{ c.gateway || "--" }}
              </span>
            </div>
            <div class="d-flex justify-space-between align-center">
              <span class="custom-tile__label mb-0" style="font-size: 0.6rem"
                >Mapped Ports</span
              >
              <span
                class="text-xs font-weight-bold opacity-70 truncate ml-4"
                :title="c.ports"
              >
                {{ formatPorts(c.ports) }}
              </span>
            </div>
          </div>

          <div
            class="pa-4 pt-4 d-flex justify-space-between align-center border-top"
          >
            <div class="d-flex flex-column">
              <span
                v-if="c.created_at"
                style="
                  font-size: 0.55rem;
                  color: rgba(var(--v-theme-on-surface), 0.2);
                "
                >Created: {{ c.created_at }}</span
              >
            </div>
            <div class="d-flex gap-1">
              <v-btn
                size="x-small"
                variant="tonal"
                color="success"
                icon
                rounded="lg"
                :disabled="c.state === 'running'"
                @click="
                  confirmData = {
                    show: true,
                    action: 'start',
                    container: c,
                    loading: false,
                  }
                "
              >
                <v-icon size="14">mdi-play</v-icon>
              </v-btn>
              <v-btn
                size="x-small"
                variant="tonal"
                color="error"
                icon
                rounded="lg"
                :disabled="c.state !== 'running'"
                @click="
                  confirmData = {
                    show: true,
                    action: 'stop',
                    container: c,
                    loading: false,
                  }
                "
              >
                <v-icon size="14">mdi-stop</v-icon>
              </v-btn>
              <v-btn
                size="x-small"
                variant="tonal"
                color="warning"
                icon
                rounded="lg"
                @click="
                  confirmData = {
                    show: true,
                    action: 'restart',
                    container: c,
                    loading: false,
                  }
                "
              >
                <v-icon size="14">mdi-restart</v-icon>
              </v-btn>
              <v-btn
                size="x-small"
                variant="tonal"
                color="primary"
                icon
                rounded="lg"
                title="View Logs"
                @click="fetchLogs(c)"
              >
                <v-icon size="14">mdi-text-box-outline</v-icon>
              </v-btn>
            </div>
          </div>

          <!-- Action Loader Overlay -->
          <Transition name="fade">
            <div v-if="actionLoading === c.id" class="loader-overlay">
              <v-progress-circular
                indeterminate
                size="24"
                width="3"
                color="primary"
              ></v-progress-circular>
            </div>
          </Transition>
        </div>
      </v-col>
    </v-row>

    <!-- Confirm Dialog -->
    <ConfirmDialog
      v-model="confirmData.show"
      :title="`${confirmData.action} Container?`"
      :message="`Are you sure you want to ${confirmData.action} '${confirmData.container?.name}'?`"
      :confirm-text="confirmData.action"
      :confirm-color="
        parseStatusColor(
          confirmData.action === 'start'
            ? 'running'
            : confirmData.action === 'stop'
              ? 'stopped'
              : 'warning',
        )
      "
      :loading="confirmData.loading"
      @confirm="executeAction"
    />

    <!-- Logs Dialog -->
    <v-dialog v-model="logsDialog.show" max-width="1000px" width="90%">
      <v-card class="logs-card rounded-xl">
        <v-card-title class="d-flex align-center pa-4 bg-surface">
          <div class="metric-card__icon metric-card__icon--cpu mr-3">
            <v-icon size="18">mdi-text-box-outline</v-icon>
          </div>
          <div>
            <div
              class="text-caption font-weight-bold opacity-40 text-uppercase letter-spacing-1 mb-n1"
            >
              Container Logs
            </div>
            <div class="text-h6 font-weight-black">
              {{ logsDialog.container?.name.replace(/^\//, "") }}
            </div>
          </div>
          <v-spacer></v-spacer>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            rounded="lg"
            @click="logsDialog.show = false"
          ></v-btn>
        </v-card-title>

        <v-divider></v-divider>

        <v-card-text class="pa-0 bg-black">
          <div
            v-if="logsDialog.loading"
            class="pa-16 d-flex flex-column align-center justify-center opacity-40"
          >
            <v-progress-circular
              indeterminate
              color="primary"
              class="mb-4"
            ></v-progress-circular>
            <div class="text-caption font-weight-bold text-uppercase">
              Streaming logs...
            </div>
          </div>
          <pre v-else class="logs-content pa-4">{{ logsDialog.content }}</pre>
        </v-card-text>

        <v-divider></v-divider>

        <v-card-actions class="pa-4 bg-surface">
          <v-spacer></v-spacer>
          <v-btn
            variant="tonal"
            rounded="lg"
            size="small"
            class="px-4 font-weight-bold"
            @click="logsDialog.show = false"
          >
            Close
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.docker-tab {
  padding: 4px;
}

/* ─── Toolbar ─────────────────────────── */
.ov-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}
.ov-toolbar__title {
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
}

/* ─── Metric Card Styling ──────────────── */
.metric-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
  transition: all 0.2s ease;
  position: relative;
}

.metric-card__header {
  padding: 14px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.metric-card__icon {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 12px;
}
.metric-card__icon--cpu {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.metric-card__icon--memory {
  background: rgba(167, 139, 250, 0.12);
  color: #a78bfa;
}

.metric-card__label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 2px;
}
.metric-card__value {
  font-size: 0.95rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.metric-card__bar {
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
  overflow: hidden;
}
.metric-card__bar-fill {
  height: 100%;
  border-radius: 100px;
  transition: width 0.6s ease;
}
.metric-card__bar-fill--success {
  background: #10b981;
}
.metric-card__bar-fill--warning {
  background: #f59e0b;
}
.metric-card__bar-fill--error {
  background: #f87171;
}

.metric-card__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

/* ─── Grid Systems ────────────────────── */
.custom-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
@media (max-width: 960px) {
  .custom-grid {
    grid-template-columns: 1fr 1fr;
  }
}
@media (max-width: 480px) {
  .custom-grid {
    grid-template-columns: 1fr;
  }
}
.custom-tile {
  padding: 14px 16px;
  background: rgba(var(--v-theme-on-surface), 0.015);
  text-align: center;
}
.custom-tile__label {
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 4px;
}
.custom-tile__value {
  font-size: 1.15rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.disk-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.disk-partition {
  background: rgba(var(--v-theme-on-surface), 0.015);
}
.disk-partition__name {
  font-size: 0.65rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.3);
  display: flex;
  align-items: center;
}
.disk-partition__space {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

/* ─── Shared UI Elements ──────────────── */
.inc-row__badge {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 7px;
  border-radius: 5px;
}
.inc-row__badge--open {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.inc-row__badge--resolved {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}

.loader-overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.border-bottom {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.border-top {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.border-left {
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.search-field :deep(.v-field__outline) {
  opacity: 0.2;
}
.search-field :deep(.v-field__input) {
  font-size: 0.85rem;
}

.command-input :deep(.v-field__prefix) {
  font-family: "JetBrains Mono", monospace;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--v-theme-primary);
  opacity: 0.8;
  margin-right: 8px;
}

.logs-content {
  min-height: 400px;
  max-height: 70vh;
  overflow-y: auto;
  margin: 0;
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 0.8rem;
  color: #fff;
  background: #000;
  white-space: pre-wrap;
  word-wrap: break-word;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.1) transparent;
}

.logs-card {
  background: var(--v-theme-surface) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5) !important;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

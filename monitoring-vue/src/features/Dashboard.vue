<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";
import moment from "moment";
import { useRouter } from "vue-router";
import StatCard from "@common/StatCard.vue";
import AnomalyCauseWidget from "./ai/AnomalyCauseWidget.vue";
import { dashboardService } from "@api";
import { formatRelativeTime, formatTimeOnly, formatShortDate } from "@utils/format";
import { useSocket } from "@composables/useSocket";
import type { Device, Incident, PaginatedResponse } from "@types";

const router = useRouter();
const { on, join, isConnected: checkConnection } = useSocket();

// ——— State ———————————————————————————————————————————————————————————
const liveDevices = ref<Device[]>([]);
const liveIncidents = ref<Incident[]>([]);
const lastUpdated = ref(moment());
const isConnected = ref(false);
const loading = ref(true);

const liveStats = ref({
  avg_cpu: 0,
  avg_memory: 0,
  avg_disk: 0,
});

const statsHistory = ref({
  cpu: [] as number[],
  memory: [] as number[],
  disk: [] as number[],
});

const MAX_HISTORY = 20;

const dataRange = ref({
  start: null as string | null,
  end: null as string | null,
});

// ——— Computed Metrics ————————————————————————————————————————————————
const totalDevices = computed(() => liveDevices.value.length);
const onlineDevices = computed(
  () => liveDevices.value.filter((d) => d.status === "online").length,
);
const offlineDevices = computed(
  () => liveDevices.value.filter((d) => d.status === "offline").length,
);

const incidentCounts = computed(() => {
  const counts = { info: 0, warning: 0, critical: 0 };
  liveIncidents.value.forEach((inc) => {
    if (counts[inc.severity as keyof typeof counts] !== undefined) {
      counts[inc.severity as keyof typeof counts]++;
    }
  });
  return counts;
});

const avgUptime = computed(() => {
  if (liveDevices.value.length === 0) return "0s";
  const totalSeconds = liveDevices.value.reduce((acc, d) => {
    const uptimeValue = parseFloat(d.uptime?.value as any);
    return acc + (isNaN(uptimeValue) ? 0 : uptimeValue);
  }, 0);

  const avgSeconds = totalSeconds / liveDevices.value.length;

  if (avgSeconds <= 0) return "0s";
  if (avgSeconds < 60) return `${Math.floor(avgSeconds)}s`;
  const minutes = Math.floor(avgSeconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ${minutes % 60}m`;
});

const formattedDataRange = computed(() => {
  if (!dataRange.value.start || !dataRange.value.end) return "No Data";
  const start = formatShortDate(dataRange.value.start);
  const end = formatShortDate(dataRange.value.end);
  return `${start} - ${end}`;
});

// ——— Data Fetching ———————————————————————————————————————————————————
const fetchData = async () => {
  try {
    const [statsRes, devicesRes, incidentsRes, chartRes] = await Promise.all([
      dashboardService.getStats(),
      dashboardService.getDevices(),
      dashboardService.getActiveIncidents(),
      dashboardService.getChartData(),
    ]);

    liveStats.value.avg_cpu = Math.round(statsRes.cpu || 0);
    liveStats.value.avg_memory = Math.round(statsRes.memory || 0);
    liveStats.value.avg_disk = Math.round(statsRes.disk || 0);

    if (statsRes.data_range) {
      dataRange.value = statsRes.data_range;
    }

    // Process chart data for sparklines
    const history = {
      cpu: [] as number[],
      memory: [] as number[],
      disk: [] as number[],
    };
    chartRes.forEach((row: any) => {
      if (history[row.metric_type as keyof typeof history]) {
        history[row.metric_type as keyof typeof history].push(
          Number(row.avg_value),
        );
      }
    });

    // Set initial history (ensure we have new array references)
    statsHistory.value = {
      cpu: history.cpu.slice(-MAX_HISTORY),
      memory: history.memory.slice(-MAX_HISTORY),
      disk: history.disk.slice(-MAX_HISTORY),
    };

    liveDevices.value = devicesRes.map((item: any) =>
      item.device
        ? {
            ...item.device,
            uptime: item.latest_metrics?.find(
              (m: any) => m.metric_type === "uptime",
            ),
          }
        : item,
    );

    liveIncidents.value =
      (incidentsRes as PaginatedResponse<Incident>).data || incidentsRes;
    lastUpdated.value = moment();
  } catch (err: any) {
    console.error("Failed to fetch dashboard data:", err);
  } finally {
    loading.value = false;
  }
};

// ——— WebSocket Handlers ——————————————————————————————————————————————
const onConnect = () => (isConnected.value = true);
const onDisconnect = () => (isConnected.value = false);

const onDashboardUpdated = (event: any) => {
  lastUpdated.value = moment();

  // Update global stats and history
  if (event.global_stats) {
    const newHistory = { ...statsHistory.value };
    let changed = false;

    if (event.global_stats.cpu !== undefined) {
      const val = Math.round(event.global_stats.cpu);
      liveStats.value.avg_cpu = val;
      newHistory.cpu = [...newHistory.cpu, val].slice(-MAX_HISTORY);
      changed = true;
    }
    if (event.global_stats.memory !== undefined) {
      const val = Math.round(event.global_stats.memory);
      liveStats.value.avg_memory = val;
      newHistory.memory = [...newHistory.memory, val].slice(-MAX_HISTORY);
      changed = true;
    }
    if (event.global_stats.disk !== undefined) {
      const val = Math.round(event.global_stats.disk);
      liveStats.value.avg_disk = val;
      newHistory.disk = [...newHistory.disk, val].slice(-MAX_HISTORY);
      changed = true;
    }

    if (changed) {
      statsHistory.value = newHistory;
    }
  }

  // Update full device list
  if (event.devices && Array.isArray(event.devices)) {
    liveDevices.value = event.devices;
  } else if (event.device_id) {
    const idx = liveDevices.value.findIndex((d) => d.id === event.device_id);
    if (idx !== -1) {
      liveDevices.value[idx].status = event.status;
      if (event.uptime) liveDevices.value[idx].uptime = event.uptime;
    }
  }

  // Update incidents
  if (event.incidents && Array.isArray(event.incidents)) {
    liveIncidents.value = event.incidents;
  }
};

const onAlertTriggered = (event: any) => {
  liveIncidents.value.unshift({
    id: event.incident_id,
    device_name: event.device_name,
    message: event.message,
    severity: event.severity,
    triggered_at: event.updated_at,
    status: "open",
  } as Incident);
};

const onIncidentUpdated = (event: any) => {
  const idx = liveIncidents.value.findIndex(
    (inc) => inc.id === event.incident_id,
  );
  if (idx !== -1) {
    if (event.status === "resolved") {
      liveIncidents.value.splice(idx, 1);
    } else {
      liveIncidents.value[idx].status = event.status;
    }
  } else if (event.status === "open") {
    fetchData();
  }
};

// ——— Lifecycle ———————————————————————————————————————————————————————
onMounted(() => {
  fetchData();
  on("connect", onConnect);
  on("disconnect", onDisconnect);
  join("dashboard");
  on("dashboard.updated", onDashboardUpdated);
  on("alert.triggered", onAlertTriggered);
  on("incident.updated", onIncidentUpdated);
  if (checkConnection()) onConnect();
});

onUnmounted(() => {
});
</script>

<template>
  <div class="dashboard-container">
    <div class="dashboard-content">
      <!-- ═══════════════ Header ═══════════════ -->
      <header class="dashboard-header mb-8">
        <div class="header-left">
          <h1 class="page-title">Infrastructure Overview</h1>
          <p class="page-subtitle">Real-time monitoring across your cluster</p>
        </div>
        <div class="header-right">
          <div class="status-badge" :class="{ 'is-online': isConnected }">
            <span class="status-dot"></span>
            <span class="status-label">{{
              isConnected ? "Online" : "Reconnecting"
            }}</span>
          </div>
          <div class="v-divider vertical mx-4"></div>
          <div class="timestamp">
            <v-icon size="16" class="mr-1">mdi-clock-outline</v-icon>
            {{ formatTimeOnly(lastUpdated) }}
          </div>
          <v-btn
            color="primary"
            variant="flat"
            prepend-icon="mdi-plus"
            class="ml-6 action-btn"
            @click="router.push({ name: 'devices.create' })"
          >
            Add Device
          </v-btn>
        </div>
      </header>

      <v-row>
        <!-- ═══════════════ Left Panel: Key Metrics ═══════════════ -->
        <v-col cols="12" lg="8">
          <div class="section-block">
            <div class="section-header">
              <h2 class="section-title">Core Performance</h2>
              <div class="data-range-info">{{ formattedDataRange }}</div>
            </div>

            <v-row>
              <v-col cols="12" md="4">
                <StatCard
                  label="Global CPU"
                  :value="liveStats.avg_cpu"
                  suffix="%"
                  icon="mdi-cpu-64-bit"
                  color="primary"
                  :sparkline-data="statsHistory.cpu"
                  :loading="loading"
                />
              </v-col>
              <v-col cols="12" md="4">
                <StatCard
                  label="Global RAM"
                  :value="liveStats.avg_memory"
                  suffix="%"
                  icon="mdi-memory"
                  color="info"
                  :sparkline-data="statsHistory.memory"
                  :loading="loading"
                />
              </v-col>
              <v-col cols="12" md="4">
                <StatCard
                  label="Storage"
                  :value="liveStats.avg_disk"
                  suffix="%"
                  icon="mdi-database-outline"
                  color="warning"
                  :sparkline-data="statsHistory.disk"
                  :loading="loading"
                />
              </v-col>
            </v-row>
          </div>

          <div class="section-block mt-8">
            <div class="section-header">
              <h2 class="section-title">Network Status</h2>
            </div>
            <v-row dense>
              <v-col cols="6" md="3">
                <StatCard
                  label="Nodes"
                  :value="totalDevices"
                  icon="mdi-server"
                  color="primary"
                  :loading="loading"
                />
              </v-col>
              <v-col cols="6" md="3">
                <StatCard
                  label="Online"
                  :value="onlineDevices"
                  icon="mdi-check-circle"
                  color="success"
                  :loading="loading"
                />
              </v-col>
              <v-col cols="6" md="3">
                <StatCard
                  label="Offline"
                  :value="offlineDevices"
                  icon="mdi-power-off"
                  color="error"
                  :loading="loading"
                />
              </v-col>
              <v-col cols="6" md="3">
                <StatCard
                  label="Uptime"
                  :value="avgUptime"
                  icon="mdi-timer-outline"
                  color="secondary"
                  :loading="loading"
                />
              </v-col>
            </v-row>
          </div>
        </v-col>

        <!-- ═══════════════ Right Panel: Incidents & Alerts ═══════════════ -->
        <v-col cols="12" lg="4">
          <AnomalyCauseWidget :devices="liveDevices" :loading="loading" class="mb-6" />
          <div class="section-block h-100">
            <div class="section-header">
              <h2 class="section-title">Active Thresholds</h2>
              <v-btn
                variant="text"
                size="small"
                color="primary"
                @click="router.push({ name: 'incidents_system.index' })"
                >View All</v-btn
              >
            </div>

            <div class="incidents-container">
              <div v-if="loading" class="incident-list">
                <v-skeleton-loader
                  v-for="n in 5"
                  :key="n"
                  type="list-item-two-line"
                  class="bg-transparent mb-2"
                ></v-skeleton-loader>
              </div>
              <div v-else-if="liveIncidents.length > 0" class="incident-list">
                <div
                  v-for="incident in liveIncidents.slice(0, 5)"
                  :key="incident.id"
                  class="incident-item"
                  :class="`is-${incident.severity}`"
                >
                  <div class="item-marker"></div>
                  <div class="item-content">
                    <div class="item-top">
                      <span class="item-node">{{ incident.device_name }}</span>
                      <span class="item-time">{{
                        formatRelativeTime(incident.triggered_at)
                      }}</span>
                    </div>
                    <p class="item-msg">{{ incident.message }}</p>
                  </div>
                </div>
              </div>

              <!-- All Clear State -->
              <div v-else class="status-clean">
                <v-icon size="48" color="success" class="mb-4"
                  >mdi-shield-check-outline</v-icon
                >
                <h3 class="status-clean-title">Systems Nominal</h3>
                <p class="status-clean-text">No active incidents detected.</p>
              </div>
            </div>

            <div class="alert-counters mt-6">
              <div class="counter-box is-error">
                <template v-if="!loading">
                  <span class="count">{{ incidentCounts.critical }}</span>
                </template>
                <v-skeleton-loader v-else type="heading" width="40" class="bg-transparent"></v-skeleton-loader>
                <span class="label">Critical</span>
              </div>
              <div class="counter-box is-warning">
                <template v-if="!loading">
                  <span class="count">{{ incidentCounts.warning }}</span>
                </template>
                <v-skeleton-loader v-else type="heading" width="40" class="bg-transparent"></v-skeleton-loader>
                <span class="label">Warning</span>
              </div>
            </div>
          </div>
        </v-col>
      </v-row>
    </div>
  </div>
</template>

<style scoped>
.dashboard-container {
  padding: 32px;
  background-color: rgb(var(--v-theme-background));
  min-height: 100vh;
  color: rgba(var(--v-theme-on-background), 0.87);
}

.dashboard-content {
  max-width: 1440px;
  margin: 0 auto;
}

/* ——— Header ——— */
.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.page-title {
  font-size: 1.75rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: rgb(var(--v-theme-on-background));
  margin-bottom: 4px;
}

.page-subtitle {
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-background), 0.5);
}

.header-right {
  display: flex;
  align-items: center;
}

.status-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.3);
}

.is-online .status-dot {
  background: #10b981;
  box-shadow: 0 0 12px rgba(16, 185, 129, 0.4);
}

.status-label {
  font-size: 0.8rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.timestamp {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ——— Sections ——— */
.section-block {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 16px;
  padding: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.section-title {
  font-size: 1rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.data-range-info {
  font-size: 0.75rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.4);
  background: rgba(var(--v-theme-on-surface), 0.03);
  padding: 4px 10px;
  border-radius: 6px;
}

/* ——— Incident List ——— */
.incidents-container {
  min-height: 300px;
  display: flex;
  flex-direction: column;
}

.incident-item {
  display: flex;
  gap: 16px;
  padding: 16px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid transparent;
  border-radius: 12px;
  margin-bottom: 8px;
  transition: all 0.2s ease;
}

.incident-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-color: rgba(var(--v-theme-on-surface), 0.08);
}

.item-marker {
  width: 4px;
  border-radius: 10px;
  flex-shrink: 0;
}

.is-critical .item-marker {
  background: #ef4444;
}
.is-warning .item-marker {
  background: #f59e0b;
}
.is-info .item-marker {
  background: #3b82f6;
}

.item-content {
  flex: 1;
  min-width: 0;
}
.item-top {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
}
.item-node {
  font-size: 0.9rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
}
.item-time {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
.item-msg {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ——— Counters ——— */
.alert-counters {
  display: flex;
  gap: 12px;
}

.counter-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.counter-box .count {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1;
  margin-bottom: 4px;
}
.counter-box .label {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.counter-box.is-error .count {
  color: #ef4444;
}
.counter-box.is-warning .count {
  color: #f59e0b;
}

/* ——— Empty State ——— */
.status-clean {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 0;
  text-align: center;
}

.status-clean-title {
  font-size: 1.1rem;
  font-weight: 700;
  color: #10b981;
  margin-bottom: 4px;
}
.status-clean-text {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

/* ——— Utils ——— */
.loader-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--v-theme-background));
  z-index: 100;
}

.v-divider.vertical {
  height: 24px;
  width: 1px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}
</style>

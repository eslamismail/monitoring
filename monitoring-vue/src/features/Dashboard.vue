<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";
import { useRouter } from "vue-router";
import StatCard from "@common/StatCard.vue";
import { dashboardService } from "@api";
import moment from "moment";
import socket from "@utils/socket";
import type { Device, Incident, PaginatedResponse } from "@types";
import { useDeviceStatus } from "@composables/useDeviceStatus";

const router = useRouter();
const { getSeverityColor } = useDeviceStatus();

// ——— State ———————————————————————————————————————————————————————————
const liveDevices = ref<Device[]>([]);
const liveIncidents = ref<Incident[]>([]);
const lastUpdated = ref(new Date());
const isConnected = ref(false);
const loading = ref(true);

const liveStats = ref({
  avgCpu: 0,
  avgMemory: 0,
  avgDisk: 0,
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
    if (counts[inc.severity] !== undefined) {
      counts[inc.severity]++;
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

// ——— Data Fetching ———————————————————————————————————————————————————
const fetchData = async () => {
  try {
    const [statsRes, devicesRes, incidentsRes] = await Promise.all([
      dashboardService.getStats(),
      dashboardService.getDevices(),
      dashboardService.getActiveIncidents(),
    ]);

    liveStats.value.avgCpu = Math.round(statsRes.cpu || 0);
    liveStats.value.avgMemory = Math.round(statsRes.memory || 0);
    liveStats.value.avgDisk = Math.round(statsRes.disk || 0);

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
    lastUpdated.value = new Date();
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
  lastUpdated.value = new Date();

  // Update global stats
  if (event.global_stats) {
    if (event.global_stats.cpu !== undefined)
      liveStats.value.avgCpu = Math.round(event.global_stats.cpu);
    if (event.global_stats.memory !== undefined)
      liveStats.value.avgMemory = Math.round(event.global_stats.memory);
    if (event.global_stats.disk !== undefined)
      liveStats.value.avgDisk = Math.round(event.global_stats.disk);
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
  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.emit("join", "dashboard");
  socket.on("dashboard.updated", onDashboardUpdated);
  socket.on("alert.triggered", onAlertTriggered);
  socket.on("incident.updated", onIncidentUpdated);
  if (socket.connected) onConnect();
});

onUnmounted(() => {
  socket.off("connect", onConnect);
  socket.off("disconnect", onDisconnect);
  socket.off("dashboard.updated", onDashboardUpdated);
  socket.off("alert.triggered", onAlertTriggered);
  socket.off("incident.updated", onIncidentUpdated);
  socket.emit("leave", "dashboard");
});
</script>

<template>
  <div class="dashboard-wrapper">
    <!-- Animated Ambient Background -->
    <div class="ambient-background">
      <div class="ambient-orb ambient-orb--1"></div>
      <div class="ambient-orb ambient-orb--2"></div>
      <div class="ambient-orb ambient-orb--3"></div>
    </div>

    <div
      v-if="loading"
      class="d-flex align-center justify-center fill-height relative z-10"
      style="min-height: 400px"
    >
      <v-progress-circular indeterminate color="primary" size="56" :width="3" />
    </div>

    <div v-else class="dashboard relative z-10">
      <!-- Premium Glass Header -->
      <div class="dashboard-header glass-panel">
        <div class="header-content">
          <div>
            <h1 class="header-title">Dashboard</h1>
            <p class="header-subtitle">Real-time network intelligence</p>
          </div>
          <div class="header-actions">
            <div
              class="status-indicator"
              :class="isConnected ? 'status--live' : 'status--offline'"
            >
              <span class="status-dot"></span>
              <span class="status-text">{{
                isConnected ? "Live Connection" : "Offline"
              }}</span>
            </div>
            <div class="time-badge">
              <v-icon size="14" class="mr-1">mdi-clock-outline</v-icon>
              {{ moment(lastUpdated).fromNow() }}
            </div>
            <v-btn
              color="primary"
              prepend-icon="mdi-plus"
              elevation="6"
              class="add-btn"
              @click="router.push({ name: 'devices.create' })"
            >
              Add Device
            </v-btn>
          </div>
        </div>
      </div>

      <!-- ═══════ Core Metrics ═══════ -->
      <div class="section pt-6">
        <div class="section__header">
          <div class="section__title-wrap">
            <v-icon color="primary" class="mr-3" size="24"
              >mdi-server-network</v-icon
            >
            <h2 class="section__title">Infrastructure Health</h2>
          </div>
        </div>

        <v-row class="mt-2">
          <v-col cols="6" lg="3">
            <StatCard
              label="Total Devices"
              :value="totalDevices"
              icon="mdi-dns-outline"
              color="primary"
            />
          </v-col>
          <v-col cols="6" lg="3">
            <StatCard
              label="Online"
              :value="onlineDevices"
              icon="mdi-check-circle-outline"
              color="success"
            />
          </v-col>
          <v-col cols="6" lg="3">
            <StatCard
              label="Offline"
              :value="offlineDevices"
              icon="mdi-close-circle-outline"
              color="error"
            />
          </v-col>
          <v-col cols="6" lg="3">
            <StatCard
              label="Average Uptime"
              :value="avgUptime"
              icon="mdi-timer-outline"
              color="info"
            />
          </v-col>
        </v-row>
      </div>

      <!-- ═══════ Observability ═══════ -->
      <div class="section mt-10">
        <div class="section__header">
          <div class="section__title-wrap">
            <v-icon color="secondary" class="mr-3" size="24"
              >mdi-chart-donut-variant</v-icon
            >
            <h2 class="section__title">Resource Utilization</h2>
          </div>
        </div>

        <v-row class="mt-2">
          <v-col cols="12" md="4">
            <StatCard
              label="CPU Usage"
              :value="liveStats.avgCpu"
              suffix="%"
              icon="mdi-cpu-64-bit"
              color="primary"
            />
          </v-col>
          <v-col cols="12" md="4">
            <StatCard
              label="Memory Usage"
              :value="liveStats.avgMemory"
              suffix="%"
              icon="mdi-memory"
              color="secondary"
            />
          </v-col>
          <v-col cols="12" md="4">
            <StatCard
              label="Disk Usage"
              :value="liveStats.avgDisk"
              suffix="%"
              icon="mdi-harddisk"
              color="warning"
            />
          </v-col>
        </v-row>
      </div>

      <!-- ═══════ Alerts & Incidents ═══════ -->
      <v-row class="section mt-10 pb-12">
        <!-- Alerts Column -->
        <v-col cols="12" lg="4">
          <div class="section__header mb-4">
            <div class="section__title-wrap">
              <v-icon color="warning" class="mr-3" size="24"
                >mdi-bell-badge-outline</v-icon
              >
              <h2 class="section__title">Active Thresholds</h2>
            </div>
          </div>

          <div class="d-flex flex-column" style="gap: 16px">
            <StatCard
              label="Critical Alerts"
              :value="incidentCounts.critical"
              icon="mdi-alert-octagram-outline"
              :color="incidentCounts.critical > 0 ? 'error' : 'grey'"
              clickable
              @click="
                router.push({
                  name: 'incidents.index',
                  query: { severity: 'critical' },
                })
              "
            />
            <StatCard
              label="Warning Alerts"
              :value="incidentCounts.warning"
              icon="mdi-alert-outline"
              :color="incidentCounts.warning > 0 ? 'warning' : 'grey'"
              clickable
              @click="
                router.push({
                  name: 'incidents.index',
                  query: { severity: 'warning' },
                })
              "
            />
            <StatCard
              label="Info Alerts"
              :value="incidentCounts.info"
              icon="mdi-information-outline"
              :color="incidentCounts.info > 0 ? 'info' : 'grey'"
              clickable
              @click="
                router.push({
                  name: 'incidents.index',
                  query: { severity: 'info' },
                })
              "
            />
          </div>
        </v-col>

        <!-- Active Incidents Column -->
        <v-col cols="12" lg="8">
          <div
            class="section__header mb-4 d-flex justify-space-between align-center"
          >
            <div class="section__title-wrap">
              <v-icon color="error" class="mr-3" size="24"
                >mdi-shield-alert-outline</v-icon
              >
              <h2 class="section__title">Recent Incidents</h2>
              <div
                v-if="liveIncidents.length > 0"
                class="incident-badge pulse-error"
              >
                {{ liveIncidents.length }}
              </div>
            </div>

            <v-btn
              variant="tonal"
              color="primary"
              size="small"
              class="glass-btn text-none font-weight-bold"
              append-icon="mdi-arrow-right"
              @click="router.push({ name: 'incidents.index' })"
            >
              View Full History
            </v-btn>
          </div>

          <div class="incidents-panel glass-panel">
            <div v-if="liveIncidents.length > 0" class="incidents-list">
              <div
                v-for="incident in liveIncidents.slice(0, 6)"
                :key="incident.id"
                class="premium-incident-row"
              >
                <!-- Glowing Severity Line -->
                <div
                  class="severity-line"
                  :class="`severity-line--${incident.severity}`"
                ></div>

                <div
                  class="incident-icon-box"
                  :class="`icon-bg--${incident.severity}`"
                >
                  <v-icon size="20" :class="`text-${incident.severity}`">
                    {{
                      incident.severity === "critical"
                        ? "mdi-alert-octagon"
                        : "mdi-alert"
                    }}
                  </v-icon>
                </div>

                <div class="incident-details">
                  <h3 class="device-name">{{ incident.device_name }}</h3>
                  <p class="incident-message">{{ incident.message }}</p>
                </div>

                <div class="incident-timing">
                  <v-chip
                    :color="getSeverityColor(incident.severity)"
                    size="small"
                    variant="flat"
                    class="severity-chip"
                  >
                    {{ incident.severity }}
                  </v-chip>
                  <span class="time-ago">{{
                    moment(incident.triggered_at).fromNow()
                  }}</span>
                </div>
              </div>
            </div>

            <!-- Empty State -->
            <div v-else class="empty-state">
              <div class="pulsing-shield mb-6">
                <div class="shield-ring shield-ring-1"></div>
                <div class="shield-ring shield-ring-2"></div>
                <v-icon size="64" color="success">mdi-shield-check</v-icon>
              </div>
              <h3 class="empty-title text-success">All Systems Operational</h3>
              <p class="empty-subtitle">
                No active incidents detected across your infrastructure.
              </p>
            </div>
          </div>
        </v-col>
      </v-row>
    </div>
  </div>
</template>

<style scoped>
.dashboard-wrapper {
  position: relative;
  min-height: 100vh;
  /* Make sure container doesn't overflow horizontally due to ambient orbs */
  overflow-x: hidden;
  padding: 0 16px;
}

.dashboard {
  max-width: 1440px;
  margin: 0 auto;
}

/* ——— Ambient Animated Background ——— */
.ambient-background {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}

.ambient-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.4;
  animation: float 20s infinite ease-in-out alternate;
}

.ambient-orb--1 {
  top: -10%;
  left: -10%;
  width: 50vw;
  height: 50vw;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-primary), 0.15),
    transparent 70%
  );
  animation-delay: 0s;
}

.ambient-orb--2 {
  bottom: -20%;
  right: -10%;
  width: 60vw;
  height: 60vw;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-secondary), 0.1),
    transparent 70%
  );
  animation-delay: -5s;
}

.ambient-orb--3 {
  top: 40%;
  left: 60%;
  width: 40vw;
  height: 40vw;
  background: radial-gradient(
    circle,
    rgba(var(--v-theme-success), 0.08),
    transparent 70%
  );
  animation-delay: -10s;
}

@keyframes float {
  0% {
    transform: translate(0, 0) scale(1);
  }
  50% {
    transform: translate(5%, 5%) scale(1.05);
  }
  100% {
    transform: translate(-5%, 10%) scale(0.95);
  }
}

/* ——— Glass Panel Base ——— */
.glass-panel {
  background: rgba(var(--v-theme-surface), 0.55);
  backdrop-filter: blur(30px);
  -webkit-backdrop-filter: blur(30px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 24px;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.05),
    inset 0 1px 1px rgba(255, 255, 255, 0.1);
}

/* ——— Premium Dashboard Header ——— */
.dashboard-header {
  margin-bottom: 32px;
  padding: 24px 32px;
}

.header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
}

.header-title {
  font-size: 2rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  color: rgba(var(--v-theme-on-surface), 0.95);
  margin-bottom: 4px;
  line-height: 1.1;
}

.header-subtitle {
  font-size: 0.9rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 100px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.status--live .status-dot {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 12px rgba(var(--v-theme-success), 0.8);
  animation: pulse-dot 2s infinite;
}

.status--offline .status-dot {
  background: #9e9e9e;
}

.status-text {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.time-badge {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.6);
  padding: 8px 16px;
  border-radius: 100px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.add-btn {
  border-radius: 100px !important;
  font-weight: 700;
  letter-spacing: 0.02em;
  padding: 0 24px !important;
  height: 40px !important;
}

/* ——— Sections ——— */
.section__title-wrap {
  display: flex;
  align-items: center;
}

.section__title {
  font-size: 1.25rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: rgba(var(--v-theme-on-background), 0.9);
}

.incident-badge {
  margin-left: 12px;
  background: rgb(var(--v-theme-error));
  color: white;
  font-size: 0.75rem;
  font-weight: 800;
  padding: 2px 10px;
  border-radius: 100px;
}

/* ——— Incidents Panel ——— */
.incidents-panel {
  min-height: 380px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.premium-incident-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 20px 24px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  transition: all 0.3s ease;
  background: transparent;
}

.premium-incident-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
  transform: translateX(4px);
}
.premium-incident-row:last-child {
  border-bottom: none;
}

.severity-line {
  position: absolute;
  left: 0;
  top: 10%;
  bottom: 10%;
  width: 4px;
  border-radius: 0 4px 4px 0;
  opacity: 0.8;
}

.severity-line--critical {
  background: rgb(var(--v-theme-error));
  box-shadow: 2px 0 12px rgba(var(--v-theme-error), 0.4);
}
.severity-line--warning {
  background: rgb(var(--v-theme-warning));
  box-shadow: 2px 0 12px rgba(var(--v-theme-warning), 0.4);
}
.severity-line--info {
  background: rgb(var(--v-theme-info));
  box-shadow: 2px 0 12px rgba(var(--v-theme-info), 0.4);
}

.incident-icon-box {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.icon-bg--critical {
  background: rgba(var(--v-theme-error), 0.1);
}
.icon-bg--warning {
  background: rgba(var(--v-theme-warning), 0.1);
}
.icon-bg--info {
  background: rgba(var(--v-theme-info), 0.1);
}

.incident-details {
  flex: 1;
  min-width: 0;
}

.device-name {
  font-size: 1rem;
  font-weight: 800;
  margin-bottom: 2px;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.incident-message {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.incident-timing {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.severity-chip {
  font-weight: 800;
  font-size: 0.7rem;
  letter-spacing: 0.05em;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.time-ago {
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ——— Empty State (All Systems Operational) ——— */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 64px 24px;
}

.pulsing-shield {
  position: relative;
  width: 100px;
  height: 100px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.shield-ring {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-radius: 50%;
  border: 2px solid rgba(var(--v-theme-success), 0.4);
  animation: pulse-ring 3s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
}

.shield-ring-2 {
  animation-delay: 1.5s;
}

@keyframes pulse-ring {
  0% {
    transform: scale(0.8);
    opacity: 1;
  }
  100% {
    transform: scale(1.8);
    opacity: 0;
  }
}

@keyframes pulse-dot {
  0% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.5);
    opacity: 0.5;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

.empty-title {
  font-size: 1.25rem;
  font-weight: 900;
  margin-bottom: 4px;
}

.empty-subtitle {
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-weight: 500;
}

/* Utilities */
.relative {
  position: relative;
}
.z-10 {
  position: relative;
  z-index: 10;
}
</style>

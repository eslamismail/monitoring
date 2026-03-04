<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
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

const totalUptime = computed(() => {
  if (liveDevices.value.length === 0) return "0s";
  const totalSeconds = liveDevices.value.reduce((acc, d) => {
    const uptimeValue = parseFloat(d.uptime?.value as any);
    return acc + (isNaN(uptimeValue) ? 0 : uptimeValue);
  }, 0);

  if (totalSeconds <= 0) return "0s";
  if (totalSeconds < 60) return `${Math.floor(totalSeconds)}s`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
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
  <div
    v-if="loading"
    class="d-flex align-center justify-center fill-height"
    style="min-height: 400px"
  >
    <v-progress-circular indeterminate color="primary" size="64" />
  </div>

  <div v-else class="dashboard-container">
    <PageHeader
      title="Dashboard"
      subtitle="Real-time network summary and incidents"
    >
      <template #actions>
        <div class="d-flex align-center" style="gap: 8px">
          <v-chip
            :color="isConnected ? 'success' : 'grey'"
            variant="tonal"
            size="small"
            :prepend-icon="isConnected ? 'mdi-broadcast' : 'mdi-broadcast-off'"
          >
            {{ isConnected ? "Live" : "Offline" }}
          </v-chip>
          <v-chip variant="tonal" size="small" prepend-icon="mdi-clock-outline">
            {{ moment(lastUpdated).fromNow() }}
          </v-chip>
          <v-btn
            color="primary"
            prepend-icon="mdi-plus"
            elevation="0"
            rounded="lg"
            @click="router.push({ name: 'devices.create' })"
          >
            Add Device
          </v-btn>
        </div>
      </template>
    </PageHeader>

    <!-- System Health Section -->
    <div class="dashboard-section mt-4">
      <div class="d-flex align-center mb-4">
        <div class="section-title">System Health</div>
        <v-divider class="ml-4" />
      </div>
      <v-row>
        <v-col cols="12" sm="6" lg="3">
          <StatCard
            label="Total Devices"
            :value="totalDevices"
            icon="mdi-devices"
            color="primary"
          />
        </v-col>
        <v-col cols="12" sm="6" lg="3">
          <StatCard
            label="Online Devices"
            :value="onlineDevices"
            icon="mdi-check-circle"
            color="success"
          />
        </v-col>
        <v-col cols="12" sm="6" lg="3">
          <StatCard
            label="Offline Devices"
            :value="offlineDevices"
            icon="mdi-close-circle"
            color="error"
          />
        </v-col>
        <v-col cols="12" sm="6" lg="3">
          <StatCard
            label="Total Uptime"
            :value="totalUptime"
            icon="mdi-timer-outline"
            color="info"
          />
        </v-col>
      </v-row>
    </div>

    <!-- Performance Section -->
    <div class="dashboard-section mt-8">
      <div class="d-flex align-center mb-4">
        <div class="section-title">Performance Metrics</div>
        <v-divider class="ml-4" />
      </div>
      <v-row>
        <v-col cols="12" sm="6" md="4">
          <StatCard
            label="Average CPU"
            :value="liveStats.avgCpu"
            suffix="%"
            icon="mdi-cpu-64-bit"
            :color="
              liveStats.avgCpu > 80
                ? 'error'
                : liveStats.avgCpu > 50
                  ? 'warning'
                  : 'primary'
            "
          />
        </v-col>
        <v-col cols="12" sm="6" md="4">
          <StatCard
            label="Average RAM"
            :value="liveStats.avgMemory"
            suffix="%"
            icon="mdi-memory"
            :color="
              liveStats.avgMemory > 85
                ? 'error'
                : liveStats.avgMemory > 60
                  ? 'warning'
                  : 'secondary'
            "
          />
        </v-col>
        <v-col cols="12" sm="6" md="4" offset-sm="0">
          <StatCard
            label="Average Storage"
            :value="liveStats.avgDisk"
            suffix="%"
            icon="mdi-harddisk"
            :color="
              liveStats.avgDisk > 90
                ? 'error'
                : liveStats.avgDisk > 70
                  ? 'warning'
                  : 'success'
            "
          />
        </v-col>
      </v-row>
    </div>

    <!-- Alert Breakdown Section -->
    <div class="dashboard-section mt-8">
      <div class="d-flex align-center mb-4">
        <div class="section-title">Alerts Overview</div>
        <v-divider class="ml-4" />
      </div>
      <v-row>
        <v-col cols="12" sm="4">
          <StatCard
            label="Critical Alerts"
            :value="incidentCounts.critical"
            icon="mdi-alert-decagram"
            :color="incidentCounts.critical > 0 ? 'error' : 'grey'"
            clickable
            @click="
              router.push({
                name: 'incidents.index',
                query: { severity: 'critical' },
              })
            "
          />
        </v-col>
        <v-col cols="12" sm="4">
          <StatCard
            label="Warning Alerts"
            :value="incidentCounts.warning"
            icon="mdi-alert"
            :color="incidentCounts.warning > 0 ? 'warning' : 'grey'"
            clickable
            @click="
              router.push({
                name: 'incidents.index',
                query: { severity: 'warning' },
              })
            "
          />
        </v-col>
        <v-col cols="12" sm="4">
          <StatCard
            label="Info Alerts"
            :value="incidentCounts.info"
            icon="mdi-information"
            :color="incidentCounts.info > 0 ? 'info' : 'grey'"
            clickable
            @click="
              router.push({
                name: 'incidents.index',
                query: { severity: 'info' },
              })
            "
          />
        </v-col>
      </v-row>
    </div>

    <!-- Active Incidents Section -->
    <v-row class="mt-12 pb-12">
      <v-col cols="12">
        <v-card class="incidents-card" elevation="0">
          <v-card-title class="d-flex align-center pa-6">
            <v-avatar color="error" variant="tonal" size="40" class="mr-4">
              <v-icon size="20">mdi-alert-circle-outline</v-icon>
            </v-avatar>
            <div>
              <div class="text-h6 font-weight-black">Active Incidents</div>
              <div class="text-caption text-medium-emphasis">
                Recent events requiring attention
              </div>
            </div>
            <v-chip
              v-if="liveIncidents.length > 0"
              color="error"
              size="x-small"
              variant="flat"
              class="ml-4 font-weight-bold"
            >
              {{ liveIncidents.length }}
            </v-chip>
            <v-spacer />
            <v-btn
              variant="tonal"
              color="primary"
              size="small"
              rounded="lg"
              class="font-weight-bold"
              @click="router.push({ name: 'incidents.index' })"
            >
              View Full History
            </v-btn>
          </v-card-title>

          <v-divider class="mx-6 opacity-10" />

          <v-card-text class="pa-0">
            <v-list v-if="liveIncidents.length > 0" class="pt-0">
              <v-list-item
                v-for="incident in liveIncidents.slice(0, 8)"
                :key="incident.id"
                class="px-6 py-4 incident-item"
              >
                <template v-slot:prepend>
                  <v-avatar
                    :color="getSeverityColor(incident.severity)"
                    variant="tonal"
                    size="36"
                    class="mr-4"
                  >
                    <v-icon size="18">
                      {{
                        incident.severity === "critical"
                          ? "mdi-alert-octagon"
                          : "mdi-alert"
                      }}
                    </v-icon>
                  </v-avatar>
                </template>

                <v-list-item-title
                  class="text-subtitle-2 font-weight-bold mb-1"
                >
                  {{ incident.device_name }}
                </v-list-item-title>
                <v-list-item-subtitle class="text-caption text-medium-emphasis">
                  {{ incident.message }}
                </v-list-item-subtitle>

                <template v-slot:append>
                  <div class="text-right">
                    <div
                      class="text-caption font-weight-medium text-medium-emphasis mb-1"
                    >
                      {{ moment(incident.triggered_at).fromNow() }}
                    </div>
                    <v-chip
                      :color="getSeverityColor(incident.severity)"
                      size="x-small"
                      variant="tonal"
                      class="text-uppercase font-weight-black"
                    >
                      {{ incident.severity }}
                    </v-chip>
                  </div>
                </template>
              </v-list-item>
            </v-list>

            <div v-else class="pa-16 text-center">
              <v-icon color="grey-lighten-2" size="80" class="mb-4"
                >mdi-shield-check-outline</v-icon
              >
              <div class="text-h6 text-grey-darken-1 font-weight-black">
                All systems operational
              </div>
              <div class="text-caption text-grey">
                No active incidents found at the moment
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.dashboard-container {
  max-width: 1400px;
  margin: 0 auto;
}

.section-title {
  font-size: 0.875rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-background), 0.6);
  white-space: nowrap;
}

.incidents-card {
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 24px;
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-surface), 0.9) 0%,
    rgba(var(--v-theme-surface), 0.7) 100%
  );
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 32px -12px rgba(0, 0, 0, 0.1) !important;
}

.incident-item {
  transition: all 0.2s ease;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.04);
}

.incident-item:hover {
  background-color: rgba(var(--v-theme-primary), 0.04);
  transform: translateX(4px);
}

.incident-item:last-child {
  border-bottom: none;
}

:deep(.v-row) {
  margin-top: 0;
}
</style>

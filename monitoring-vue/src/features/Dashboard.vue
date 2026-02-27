<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, computed } from "vue";
import { useRouter } from "vue-router";
import { Line, Doughnut } from "vue-chartjs";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  TimeScale,
  Filler,
  Tooltip,
  Legend,
  ArcElement,
} from "chart.js";
import "chartjs-adapter-date-fns";
import PageHeader from "@common/PageHeader.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useChartOptions } from "@composables/useChartOptions";
import { useSettingsStore } from "@stores/settings";
import { dashboardService } from "@api";
import moment from "moment";
import socket from "@utils/socket";
import type { Device, Incident, PaginatedResponse } from "@types";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  TimeScale,
  Filler,
  Tooltip,
  Legend,
  ArcElement,
);

const router = useRouter();
const { getSeverityColor, getMetricColor } = useDeviceStatus();
const { isDark, baseLineOptions, createLineDataset, metricColors } =
  useChartOptions();
const settingsStore = useSettingsStore();

// ─── State ───────────────────────────────────────────────────────────
const liveDevices = ref<Device[]>([]);
const liveIncidents = ref<Incident[]>([]);
const lastUpdated = ref(new Date());
const isConnected = ref(false);
const loading = ref(true);

const liveStats = reactive({
  devices: { total: 0, online: 0, offline: 0, warning: 0, critical: 0 },
  incidents: 0,
  avgCpu: 0,
  avgMemory: 0,
  avgDisk: 0,
  history: {
    cpu: [] as [number, number][],
    memory: [] as [number, number][],
    disk: [] as [number, number][],
  },
});

// ─── Chart Data ──────────────────────────────────────────────────────
const cpuChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Avg CPU Load",
      liveStats.history.cpu.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.cpu.light,
      metricColors.cpu.dark,
    ),
  ],
}));

const memoryChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Avg Memory Usage",
      liveStats.history.memory.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.memory.light,
      metricColors.memory.dark,
    ),
  ],
}));

const diskChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Avg Disk Usage",
      liveStats.history.disk.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.disk.light,
      metricColors.disk.dark,
    ),
  ],
}));

const deviceStatusChartData = computed(() => ({
  labels: ["Online", "Offline", "Warning", "Critical"],
  datasets: [
    {
      data: [
        liveStats.devices.online,
        liveStats.devices.offline,
        liveStats.devices.warning,
        liveStats.devices.critical,
      ],
      backgroundColor: isDark.value
        ? ["#34D399", "#F87171", "#FBBF24", "#FB923C"]
        : ["#059669", "#DC2626", "#D97706", "#EA580C"],
      borderWidth: 0,
    },
  ],
}));

const deviceStatusChartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  cutout: "65%",
  plugins: {
    legend: {
      position: "bottom" as const,
      labels: {
        color: isDark.value ? "#CBD5E1" : "#374151",
        padding: 16,
      },
    },
    tooltip: {
      backgroundColor: isDark.value
        ? "rgba(22, 32, 50, 0.95)"
        : "rgba(255, 255, 255, 0.95)",
      titleColor: isDark.value ? "#94A3B8" : "#64748B",
      bodyColor: isDark.value ? "#E2E8F0" : "#1E293B",
      borderColor: isDark.value ? "#1E3048" : "#E2E8F0",
      borderWidth: 1,
    },
  } as const,
}));

// ─── Data Fetching ───────────────────────────────────────────────────
const fetchData = async () => {
  try {
    const [statsRes, devicesRes, chartRes, incidentsRes] = await Promise.all([
      dashboardService.getStats(),
      dashboardService.getDevices(),
      dashboardService.getChartData(),
      dashboardService.getActiveIncidents(),
    ]);

    liveStats.devices = statsRes.devices;
    liveStats.incidents = statsRes.active_incidents;
    liveStats.avgCpu = Math.round(statsRes.cpu || 0);
    liveStats.avgMemory = Math.round(statsRes.memory || 0);
    liveStats.avgDisk = Math.round(statsRes.disk || 0);

    const hCpu: [number, number][] = [];
    const hMem: [number, number][] = [];
    const hDisk: [number, number][] = [];
    chartRes.forEach((row: any) => {
      const rowTime = new Date(row.collected_at).getTime();
      if (row.metric_type === "cpu")
        hCpu.push([rowTime, Number(row.avg_value)]);
      if (row.metric_type === "memory")
        hMem.push([rowTime, Number(row.avg_value)]);
      if (row.metric_type === "disk")
        hDisk.push([rowTime, Number(row.avg_value)]);
    });
    liveStats.history.cpu = hCpu;
    liveStats.history.memory = hMem;
    liveStats.history.disk = hDisk;

    liveDevices.value = devicesRes;
    liveIncidents.value =
      (incidentsRes as PaginatedResponse<Incident>).data || incidentsRes;
    lastUpdated.value = new Date();
  } catch (err: any) {
    console.error(
      "Failed to fetch dashboard data:",
      err?.response?.data || err,
    );
  } finally {
    loading.value = false;
  }
};

// ─── Helpers ─────────────────────────────────────────────────────────
const recalculateDeviceStats = () => {
  const s = {
    total: liveDevices.value.length,
    online: 0,
    offline: 0,
    warning: 0,
    critical: 0,
  };
  liveDevices.value.forEach((d: Device) => {
    if ((s as any)[d.status] !== undefined) (s as any)[d.status]++;
  });
  liveStats.devices = s;
};

// ─── WebSocket Handlers ──────────────────────────────────────────────
const onConnect = () => {
  isConnected.value = true;
};
const onDisconnect = () => {
  isConnected.value = false;
};

const onDashboardUpdated = (event: any) => {
  lastUpdated.value = new Date();

  if (event.device_id) {
    const idx = liveDevices.value.findIndex((d) => d.id === event.device_id);
    if (idx !== -1) liveDevices.value[idx].status = event.status;
  }

  if (event.global_stats) {
    const ts = new Date(event.updated_at).getTime();
    const windowMs = settingsStore.chartTimeWindow * 1000;
    const cutoff = ts - windowMs;

    if (event.global_stats.cpu !== undefined) {
      liveStats.avgCpu = Math.round(event.global_stats.cpu);
      const arr: [number, number][] = [
        ...liveStats.history.cpu,
        [ts, event.global_stats.cpu],
      ];
      liveStats.history.cpu = arr.filter((p) => p[0] >= cutoff);
    }
    if (event.global_stats.memory !== undefined) {
      liveStats.avgMemory = Math.round(event.global_stats.memory);
      const arr: [number, number][] = [
        ...liveStats.history.memory,
        [ts, event.global_stats.memory],
      ];
      liveStats.history.memory = arr.filter((p) => p[0] >= cutoff);
    }
    if (event.global_stats.disk !== undefined) {
      liveStats.avgDisk = Math.round(event.global_stats.disk);
      const arr: [number, number][] = [
        ...liveStats.history.disk,
        [ts, event.global_stats.disk],
      ];
      liveStats.history.disk = arr.filter((p) => p[0] >= cutoff);
    }
  }

  recalculateDeviceStats();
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
  liveStats.incidents++;
};

const onIncidentUpdated = (event: any) => {
  // Update local list if status changed or data provided
  const idx = liveIncidents.value.findIndex(
    (inc) => inc.id === event.incident_id,
  );
  if (idx !== -1) {
    if (event.status === "resolved") {
      liveIncidents.value.splice(idx, 1);
      liveStats.incidents = Math.max(0, liveStats.incidents - 1);
    } else {
      liveIncidents.value[idx].status = event.status;
    }
  } else if (event.status === "open") {
    // If it's a new open incident that we missed
    fetchData();
  }

  if (event.stats) {
    liveStats.incidents = event.stats.open;
  }
};

// ─── Lifecycle ───────────────────────────────────────────────────────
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
  <div v-else>
    <PageHeader
      title="Dashboard"
      subtitle="Real-time overview of your network infrastructure"
    >
      <template #actions>
        <v-chip
          :color="isConnected ? 'success' : 'grey'"
          variant="tonal"
          size="small"
          :prepend-icon="isConnected ? 'mdi-broadcast' : 'mdi-broadcast-off'"
        >
          {{ isConnected ? "Live" : "Offline" }}
        </v-chip>
        <v-chip variant="tonal" size="small" prepend-icon="mdi-clock-outline">
          Updated {{ moment(lastUpdated).fromNow() }}
        </v-chip>
        <v-btn
          color="primary"
          prepend-icon="mdi-plus"
          @click="router.push({ name: 'devices.create' })"
          >Add Device</v-btn
        >
      </template>
    </PageHeader>

    <v-row>
      <v-col cols="12" md="4">
        <v-card class="pa-4">
          <div class="d-flex align-center justify-space-between mb-4">
            <div class="d-flex align-center" style="gap: 12px">
              <v-avatar color="primary" variant="tonal"
                ><v-icon>mdi-chip</v-icon></v-avatar
              >
              <div>
                <div class="text-body-1 font-weight-bold">CPU Load</div>
                <div class="text-caption text-medium-emphasis">Average</div>
              </div>
            </div>
            <v-chip :color="getMetricColor(liveStats.avgCpu)" variant="tonal"
              >{{ liveStats.avgCpu }}%</v-chip
            >
          </div>
          <div style="height: 200px">
            <Line :data="cpuChartData" :options="baseLineOptions" />
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-4">
          <div class="d-flex align-center justify-space-between mb-4">
            <div class="d-flex align-center" style="gap: 12px">
              <v-avatar color="secondary" variant="tonal"
                ><v-icon>mdi-memory</v-icon></v-avatar
              >
              <div>
                <div class="text-body-1 font-weight-bold">Memory</div>
                <div class="text-caption text-medium-emphasis">Average</div>
              </div>
            </div>
            <v-chip :color="getMetricColor(liveStats.avgMemory)" variant="tonal"
              >{{ liveStats.avgMemory }}%</v-chip
            >
          </div>
          <div style="height: 200px">
            <Line :data="memoryChartData" :options="baseLineOptions" />
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-4">
          <div class="d-flex align-center justify-space-between mb-4">
            <div class="d-flex align-center" style="gap: 12px">
              <v-avatar color="success" variant="tonal"
                ><v-icon>mdi-harddisk</v-icon></v-avatar
              >
              <div>
                <div class="text-body-1 font-weight-bold">Disk Usage</div>
                <div class="text-caption text-medium-emphasis">Average</div>
              </div>
            </div>
            <v-chip :color="getMetricColor(liveStats.avgDisk)" variant="tonal"
              >{{ liveStats.avgDisk }}%</v-chip
            >
          </div>
          <div style="height: 200px">
            <Line :data="diskChartData" :options="baseLineOptions" />
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-row class="mt-4">
      <v-col cols="12" md="4">
        <v-card class="pa-4 h-100">
          <div class="text-body-1 font-weight-bold mb-4">Device Health</div>
          <div style="height: 250px">
            <Doughnut
              :data="deviceStatusChartData"
              :options="deviceStatusChartOptions"
            />
          </div>
          <v-divider class="my-3" />
          <div class="d-flex justify-space-around">
            <div class="text-center">
              <div class="text-h6 font-weight-bold">
                {{ liveStats.devices.total }}
              </div>
              <div class="text-caption">Total</div>
            </div>
            <div class="text-center">
              <div class="text-h6 font-weight-bold text-success">
                {{ liveStats.devices.online }}
              </div>
              <div class="text-caption">Online</div>
            </div>
            <div class="text-center">
              <div class="text-h6 font-weight-bold text-error">
                {{ liveStats.devices.offline + liveStats.devices.critical }}
              </div>
              <div class="text-caption">Issues</div>
            </div>
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" md="8">
        <v-card class="h-100">
          <v-card-title class="d-flex align-center px-4 pt-4">
            <v-avatar color="error" variant="tonal" class="mr-3" size="36"
              ><v-icon size="18">mdi-alert-circle</v-icon></v-avatar
            >
            <span class="text-body-1 font-weight-bold">Active Incidents</span>
            <v-spacer />
            <v-btn
              variant="text"
              size="small"
              @click="router.push({ name: 'incidents.index' })"
              >View All</v-btn
            >
          </v-card-title>
          <v-list v-if="liveIncidents.length > 0">
            <v-list-item
              v-for="incident in liveIncidents.slice(0, 5)"
              :key="incident.id"
            >
              <template v-slot:prepend>
                <v-avatar
                  :color="getSeverityColor(incident.severity)"
                  variant="tonal"
                  class="mr-3"
                  size="32"
                >
                  <v-icon size="16">{{
                    incident.severity === "critical"
                      ? "mdi-alert-octagon"
                      : "mdi-alert"
                  }}</v-icon>
                </v-avatar>
              </template>
              <v-list-item-title class="text-body-2 font-weight-bold">{{
                incident.device_name
              }}</v-list-item-title>
              <v-list-item-subtitle class="text-caption">{{
                incident.message
              }}</v-list-item-subtitle>
              <template v-slot:append>
                <div class="text-caption text-medium-emphasis">
                  {{ moment(incident.triggered_at).fromNow() }}
                </div>
              </template>
            </v-list-item>
          </v-list>
          <div v-else class="pa-8 text-center text-medium-emphasis">
            No active incidents
          </div>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted, computed } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "../components/PageHeader.vue";
import { useDeviceStatus } from "../composables/useDeviceStatus";
import { useChartOptions } from "../composables/useChartOptions";
import moment from "moment";
import axios from "../utils/axios";
import socket from "../utils/socket";

const router = useRouter();
const { getStatusColor, getStatusIcon, getSeverityColor, getMetricColor } =
  useDeviceStatus();
const { isDark, baseOptions, createAreaSeries, metricColors } =
  useChartOptions();

// State
const stats = ref(null);
const liveDevices = ref([]);
const liveIncidents = ref([]);
const lastUpdated = ref(new Date());
const isConnected = ref(false);
const loading = ref(true);

const liveStats = reactive({
  devices: { total: 0, online: 0, offline: 0, warning: 0, critical: 0 },
  incidents: 0,
  avgCpu: 0,
  avgMemory: 0,
  avgDisk: 0,
  history: { cpu: [], memory: [], disk: [] },
});

const baseChartOverride = computed(() => ({
  ...baseOptions.value,
  chart: { ...baseOptions.value.chart, animation: false }, // Turn off massive redraw animations for fast polling
  xAxis: {
    ...baseOptions.value.xAxis,
    tickLength: 0,
  },
}));

const cpuChartOptions = computed(() => ({
  ...baseChartOverride.value,
  series: [
    createAreaSeries(
      "Avg CPU Load",
      liveStats.history.cpu.map((p) => [...p]),
      metricColors.cpu.light,
      metricColors.cpu.dark,
    ),
  ],
}));

const memoryChartOptions = computed(() => ({
  ...baseChartOverride.value,
  series: [
    createAreaSeries(
      "Avg Memory Usage",
      liveStats.history.memory.map((p) => [...p]),
      metricColors.memory.light,
      metricColors.memory.dark,
    ),
  ],
}));

const diskChartOptions = computed(() => ({
  ...baseChartOverride.value,
  series: [
    createAreaSeries(
      "Avg Disk Usage",
      liveStats.history.disk.map((p) => [...p]),
      metricColors.disk.light,
      metricColors.disk.dark,
    ),
  ],
}));

const deviceStatusChartOptions = computed(() => ({
  chart: { type: "pie", backgroundColor: "transparent", height: 280 },
  title: { text: null },
  credits: { enabled: false },
  plotOptions: {
    pie: {
      allowPointSelect: true,
      cursor: "pointer",
      dataLabels: { enabled: false },
      showInLegend: true,
      innerSize: "65%",
      borderWidth: 0,
    },
  },
  legend: { itemStyle: { color: isDark.value ? "#CBD5E1" : "#374151" } },
  series: [
    {
      name: "Devices",
      data: [
        {
          name: "Online",
          y: liveStats.devices.online,
          color: isDark.value ? "#34D399" : "#059669",
        },
        {
          name: "Offline",
          y: liveStats.devices.offline,
          color: isDark.value ? "#F87171" : "#DC2626",
        },
        {
          name: "Warning",
          y: liveStats.devices.warning,
          color: isDark.value ? "#FBBF24" : "#D97706",
        },
        {
          name: "Critical",
          y: liveStats.devices.critical,
          color: isDark.value ? "#FB923C" : "#EA580C",
        },
      ],
    },
  ],
}));

// Fetch initial data
const fetchData = async () => {
  try {
    const [statsRes, devicesRes, chartRes] = await Promise.all([
      axios.get("/dashboard/stats"),
      axios.get("/dashboard/devices"),
      axios.get("/dashboard/chart"),
    ]);

    stats.value = statsRes.data;
    Object.assign(liveStats, {
      ...statsRes.data,
      incidents: statsRes.data.active_incidents,
    });

    // Initialize chart history
    const hCpu = [];
    const hMem = [];
    const hDisk = [];
    chartRes.data.forEach((row) => {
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

    liveDevices.value = devicesRes.data;
    liveIncidents.value = statsRes.data.recent_incidents || [];

    // Load incidents from stats or separate endpoint if needed
    const incidentsRes = await axios.get("/incidents?status=open");
    liveIncidents.value = incidentsRes.data;
  } catch (err) {
    if (err.response) {
      console.error("Dashboard API Error:", err.response.data);
    }
    console.error("Failed to fetch dashboard data:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();

  socket.on("connect", () => {
    isConnected.value = true;
  });
  socket.on("disconnect", () => {
    isConnected.value = false;
  });

  socket.emit("join", "dashboard");
  socket.emit("join", "alerts");

  socket.on("dashboard.updated", (event) => {
    lastUpdated.value = new Date();
    // Update live lists and stats...
    if (event.device_id) {
      const idx = liveDevices.value.findIndex((d) => d.id === event.device_id);
      if (idx !== -1) liveDevices.value[idx].status = event.status;
    }

    if (event.global_stats) {
      const ts = new Date(event.updated_at).getTime();
      const oneMinuteAgo = ts - 60 * 1000;

      if (event.global_stats.cpu !== undefined) {
        liveStats.avgCpu = Math.round(event.global_stats.cpu);
        liveStats.history.cpu.push([ts, event.global_stats.cpu]);
        while (
          liveStats.history.cpu.length > 0 &&
          liveStats.history.cpu[0][0] < oneMinuteAgo
        )
          liveStats.history.cpu.shift();
      }
      if (event.global_stats.memory !== undefined) {
        liveStats.avgMemory = Math.round(event.global_stats.memory);
        liveStats.history.memory.push([ts, event.global_stats.memory]);
        while (
          liveStats.history.memory.length > 0 &&
          liveStats.history.memory[0][0] < oneMinuteAgo
        )
          liveStats.history.memory.shift();
      }
      if (event.global_stats.disk !== undefined) {
        liveStats.avgDisk = Math.round(event.global_stats.disk);
        liveStats.history.disk.push([ts, event.global_stats.disk]);
        while (
          liveStats.history.disk.length > 0 &&
          liveStats.history.disk[0][0] < oneMinuteAgo
        )
          liveStats.history.disk.shift();
      }
    }
    recalculateDeviceStats();
  });

  socket.on("alert.triggered", (event) => {
    liveIncidents.value.unshift({
      id: event.incident_id,
      device_name: event.device_name,
      message: event.message,
      severity: event.severity,
      triggered_at: event.updated_at,
    });
    liveStats.incidents++;
  });
});

onUnmounted(() => {
  socket.off("dashboard.updated");
  socket.off("alert.triggered");
  socket.emit("leave", "dashboard");
  socket.emit("leave", "alerts");
});

const recalculateDeviceStats = () => {
  const s = {
    total: liveDevices.value.length,
    online: 0,
    offline: 0,
    warning: 0,
    critical: 0,
  };
  liveDevices.value.forEach((d) => {
    if (s[d.status] !== undefined) s[d.status]++;
  });
  liveStats.devices = s;
};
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
          <highcharts :options="cpuChartOptions" />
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
          <highcharts :options="memoryChartOptions" />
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
          <highcharts :options="diskChartOptions" />
        </v-card>
      </v-col>
    </v-row>

    <v-row class="mt-4">
      <v-col cols="12" md="4">
        <v-card class="pa-4 h-100">
          <div class="text-body-1 font-weight-bold mb-4">Device Health</div>
          <highcharts :options="deviceStatusChartOptions" />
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

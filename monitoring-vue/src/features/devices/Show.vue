<script setup>
import {
  computed,
  ref,
  reactive,
  onMounted,
  onUnmounted,
  watch,
  provide,
} from "vue";
import moment from "moment";
import { useRoute, useRouter } from "vue-router";
import { Line } from "vue-chartjs";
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
} from "chart.js";
import "chartjs-adapter-date-fns";

import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useChartOptions } from "@composables/useChartOptions";
import { deviceService } from "@api";
import axios from "@utils/axios";
import { useSocket } from "@composables/useSocket";
import { useMonitoringStore } from "@stores/monitoring";
import { useAuthStore } from "@stores/auth";
import {
  formatTimeOnly,
  formatRelativeTime,
  getCountdownParts,
  formatValue,
  formatDiskSpace,
} from "@utils/format";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  TimeScale,
  Filler,
  Tooltip,
  Legend,
);

const route = useRoute();
const router = useRouter();
const {
  getStatusColor,
  getSeverityColor,
  getMetricColor,
  getEffectiveStatus,
  hasAcknowledgedIssues,
} = useDeviceStatus();
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();
const { join, leave, on, emit, connect, isConnected } = useSocket();
const authStore = useAuthStore();

const device = ref(null);
const loading = ref(true);
const isPolling = ref(false);
const updatingAgent = ref(false);
const updateConfirmDialog = ref(false);
const reScanningDocker = ref(false);
const toggleLoading = ref(false);

const overallDiskPercentage = computed(() => {
  if (
    !liveLatestMetrics.disk ||
    Object.keys(liveLatestMetrics.disk).length === 0
  )
    return null;
  let totalKb = 0;
  let usedKb = 0;
  let validSizes = false;

  Object.values(liveLatestMetrics.disk).forEach((d) => {
    if (d.metadata && d.metadata.total_kb) {
      validSizes = true;
      totalKb += d.metadata.total_kb;
      if (d.metadata.used_kb !== undefined) {
        usedKb += d.metadata.used_kb;
      } else if (d.metadata.free_kb !== undefined) {
        usedKb += d.metadata.total_kb - d.metadata.free_kb;
      } else {
        usedKb += ((parseFloat(d.value) || 0) / 100) * d.metadata.total_kb;
      }
    }
  });

  if (validSizes && totalKb > 0) {
    return (usedKb / totalKb) * 100;
  }

  const vals = Object.values(liveLatestMetrics.disk).map(
    (d) => parseFloat(d.value) || 0,
  );
  return vals.reduce((a, b) => a + b, 0) / vals.length;
});

const currentTime = ref(Date.now());
let timer = null;

const deleteDialog = ref(false);
const deleteLoading = ref(false);

const liveLatestMetrics = reactive({
  cpu: null,
  memory: null,
  active_users: null,
  http_users: null,
  https_users: null,
  disk: {},
  custom: {},
  uptime: null,
  database: {},
  last_polled_at: null,
});
const latest_forensic_id = ref(null);
const liveIncidents = ref([]);
const liveNetworkStats = reactive({});
const history = reactive({
  cpu: [],
  memory: [],
  active_users: [],
  disk: {},
  database: {},
});
const predictionHistory = ref([]);

const monitoringStore = useMonitoringStore();

const deviceChartOptions = computed(() => ({
  ...baseLineOptions.value,
  scales: {
    ...baseLineOptions.value.scales,
    y: { ...baseLineOptions.value.scales.y },
  },
}));

const cpuChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "CPU Load",
      history.cpu.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.cpu.light,
      metricColors.cpu.dark,
    ),
  ],
}));

const memoryChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Memory Usage",
      history.memory.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.memory.light,
      metricColors.memory.dark,
    ),
  ],
}));

const activeUsersChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Active Connections",
      history.active_users.map((p) => ({ x: p[0], y: p[1] })),
      metricColors.active_users.light,
      metricColors.active_users.dark,
    ),
  ],
}));

const activeUsersChartOptions = computed(() => ({
  ...baseLineOptions.value,
  plugins: {
    ...baseLineOptions.value.plugins,
    tooltip: {
      ...baseLineOptions.value.plugins.tooltip,
      callbacks: {
        label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y}`,
      },
    },
  },
  scales: {
    ...baseLineOptions.value.scales,
    y: {
      ...baseLineOptions.value.scales.y,
      min: 0,
      max: undefined, // Allow auto-scaling for user counts
      ticks: {
        ...baseLineOptions.value.scales.y.ticks,
        callback: (val) => `${Number(val)}`,
      },
    },
  },
}));

// ─── Protocol label ────────────────────────────────────────────────
const protocolLabel = computed(() => {
  if (!device.value) return "";
  if (device.value.connection_type === "winrm") return "WinRM";
  if (device.value.connection_type === "local_agent") return "Local Agent";
  return `SNMPv${device.value.snmp_version}`;
});

const protocolIcon = computed(() => {
  if (!device.value) return "mdi-server";
  if (device.value.connection_type === "winrm") return "mdi-microsoft-windows";
  if (device.value.connection_type === "local_agent")
    return "mdi-robot-outline";
  return "mdi-router-network";
});

// ─── Status helpers ────────────────────────────────────────────────
const statusClass = computed(() => {
  if (!device.value) return "";
  return `status--${device.value.status}`;
});

const osIcon = computed(() => {
  const os = device.value?.spec?.os_name?.toLowerCase() || "";
  if (os.includes("windows")) return "mdi-microsoft-windows";
  if (os.includes("linux") || os.includes("ubuntu") || os.includes("debian"))
    return "mdi-linux";
  return "mdi-server-outline";
});

// ─── Fetch ────────────────────────────────────────────────────────
const fetchData = async () => {
  loading.value = true;
  device.value = null;
  try {
    const id = route.params.id;
    // consolidated fetch from backend getShowData
    const data = await deviceService.getById(id);

    device.value = data.device;
    liveIncidents.value = data.incidents || [];
    predictionHistory.value = data.predictionHistory || [];
    latest_forensic_id.value = data.latestForensicId;

    if (device.value) {
      device.value.open_incidents_count = data.openIncidentsCount;
      device.value.acknowledged_incidents_count =
        data.acknowledgedIncidentsCount;
    }

    if (data.metrics) {
      history.cpu =
        data.metrics.cpu?.map((m) => [m.collected_at, m.value]) || [];
      history.memory =
        data.metrics.memory?.map((m) => [m.collected_at, m.value]) || [];
      history.active_users =
        data.metrics.active_users?.map((m) => [m.collected_at, m.value]) || [];
      history.database = data.metrics.database || {};

      if (data.latestMetrics) {
        const latest = data.latestMetrics;
        liveLatestMetrics.cpu = latest.cpu;
        liveLatestMetrics.memory = latest.memory;
        liveLatestMetrics.uptime = latest.uptime;
        liveLatestMetrics.active_users = latest.active_users;
        liveLatestMetrics.http_users = latest.http_users;
        liveLatestMetrics.https_users = latest.https_users;

        const latestTs =
          latest.cpu?.collected_at ||
          latest.memory?.collected_at ||
          latest.uptime?.collected_at;

        if (latestTs) liveLatestMetrics.last_polled_at = latestTs;
        if (latest.disk) Object.assign(liveLatestMetrics.disk, latest.disk);
        if (latest.custom)
          Object.assign(liveLatestMetrics.custom, latest.custom);
        if (latest.database)
          Object.assign(liveLatestMetrics.database, latest.database);

        if (latest.network_in || latest.network_out) {
          const newNetworkStats = {};
          if (latest.network_in) {
            Object.entries(latest.network_in).forEach(([iface, m]) => {
              if (!newNetworkStats[iface]) newNetworkStats[iface] = {};
              newNetworkStats[iface].in = m;
            });
          }
          if (latest.network_out) {
            Object.entries(latest.network_out).forEach(([iface, m]) => {
              if (!newNetworkStats[iface]) newNetworkStats[iface] = {};
              newNetworkStats[iface].out = m;
            });
          }
          for (const key in liveNetworkStats) delete liveNetworkStats[key];
          Object.assign(liveNetworkStats, newNetworkStats);
        }
      }
    }
  } catch (err) {
    if (err.response?.status === 404) {
      router.push({ name: "devices.index" });
      return;
    }
    console.error("Failed to fetch device data:", err);
  } finally {
    loading.value = false;
  }
};

let currentDeviceRoom = "";

const handleDeviceUpdated = (event) => {
  const evId = event?.device_id ?? event?.id;
  if (evId == null || String(evId) !== String(route.params.id)) return;

  if (event.status && device.value && device.value.status !== event.status) {
    device.value.status = event.status;
  }
  if (event.open_incidents_count !== undefined && device.value) {
    device.value.open_incidents_count = event.open_incidents_count;
  }
  if (event.acknowledged_incidents_count !== undefined && device.value) {
    device.value.acknowledged_incidents_count =
      event.acknowledged_incidents_count;
  }
  if (event.device_data && device.value) {
    if (event.device_data.sys_name !== undefined)
      device.value.sys_name = event.device_data.sys_name;
    if (event.device_data.sys_location !== undefined)
      device.value.sys_location = event.device_data.sys_location;
    if (event.device_data.sys_descr !== undefined)
      device.value.sys_descr = event.device_data.sys_descr;
    if (event.device_data.ip_address !== undefined)
      device.value.ip_address = event.device_data.ip_address;
    if (event.device_data.spec !== undefined) {
      if (!device.value.spec) {
        device.value.spec = event.device_data.spec;
      } else if (event.device_data.spec) {
        Object.assign(device.value.spec, event.device_data.spec);
      } else {
        device.value.spec = null;
      }
    }
  }

  let metricsArray = [];
  if (Array.isArray(event.raw_metrics) && event.raw_metrics.length > 0) {
    metricsArray = event.raw_metrics;
  } else if (Array.isArray(event.metrics) && event.metrics.length > 0) {
    metricsArray = event.metrics;
  } else if (event.metrics && typeof event.metrics === "object") {
    metricsArray = [];
    Object.entries(event.metrics).forEach(([type, items]) => {
      if (Array.isArray(items)) {
        items.forEach((item) => {
          metricsArray.push({
            metric_type: type,
            ...item,
          });
        });
      }
    });
  }

  const latest = event.latest_metrics || event.latestMetrics;
  if (latest) {
    if (latest.cpu) liveLatestMetrics.cpu = latest.cpu;
    if (latest.memory) liveLatestMetrics.memory = latest.memory;
    if (latest.uptime) liveLatestMetrics.uptime = latest.uptime;
    if (latest.active_users) liveLatestMetrics.active_users = latest.active_users;
    if (latest.http_users) liveLatestMetrics.http_users = latest.http_users;
    if (latest.https_users) liveLatestMetrics.https_users = latest.https_users;
    if (latest.disk) Object.assign(liveLatestMetrics.disk, latest.disk);
    if (latest.custom) Object.assign(liveLatestMetrics.custom, latest.custom);
    if (latest.database) Object.assign(liveLatestMetrics.database, latest.database);
  }

  if (metricsArray.length > 0) {
    const defaultTs = event.updated_at
      ? moment(event.updated_at).valueOf()
      : moment().valueOf();
    liveLatestMetrics.last_polled_at = defaultTs;

    const hasDisk = metricsArray.some((m) => m.metric_type === "disk");
    const hasCustom = metricsArray.some((m) => m.metric_type === "custom");
    const hasDatabase = metricsArray.some(
      (m) => m.metric_type === "database",
    );
    const hasNetwork = metricsArray.some((m) =>
      m.metric_type?.startsWith("network"),
    );

    const newDiskMetrics = hasDisk ? {} : { ...liveLatestMetrics.disk };
    const newCustomMetrics = hasCustom ? {} : { ...liveLatestMetrics.custom };
    const newDatabaseMetrics = hasDatabase
      ? {}
      : { ...liveLatestMetrics.database };
    const newNetworkStats = hasNetwork ? {} : { ...liveNetworkStats };
    let networkChanged = hasNetwork;
    const oneHourAgo = defaultTs - 60 * 60 * 1000;

    metricsArray.forEach((m) => {
      if (m.metadata && typeof m.metadata === "string") {
        try {
          m.metadata = JSON.parse(m.metadata);
        } catch (e) {}
      }
      const mTs = m.collected_at ? moment(m.collected_at).valueOf() : defaultTs;

      if (m.metric_type === "cpu") {
        liveLatestMetrics.cpu = m;
        if (!history.cpu.some((p) => p[0] === mTs)) {
          history.cpu.push([mTs, Number(m.value)]);
          while (history.cpu.length > 0 && history.cpu[0][0] < oneHourAgo)
            history.cpu.shift();
        }
      } else if (m.metric_type === "memory") {
        liveLatestMetrics.memory = m;
        if (!history.memory.some((p) => p[0] === mTs)) {
          history.memory.push([mTs, Number(m.value)]);
          while (
            history.memory.length > 0 &&
            history.memory[0][0] < oneHourAgo
          )
            history.memory.shift();
        }
      } else if (m.metric_type === "active_users") {
        liveLatestMetrics.active_users = m;
        if (!history.active_users.some((p) => p[0] === mTs)) {
          history.active_users.push([mTs, Number(m.value)]);
          while (
            history.active_users.length > 0 &&
            history.active_users[0][0] < oneHourAgo
          )
            history.active_users.shift();
        }
      } else if (m.metric_type === "http_users") {
        liveLatestMetrics.http_users = m;
      } else if (m.metric_type === "https_users") {
        liveLatestMetrics.https_users = m;
      } else if (m.metric_type === "disk" && m.identifier) {
        newDiskMetrics[m.identifier] = m;
      } else if (m.metric_type === "custom" && m.identifier) {
        newCustomMetrics[m.identifier] = m;
      } else if (m.metric_type === "database" && m.identifier) {
        newDatabaseMetrics[m.identifier] = m;
      } else if (m.metric_type?.startsWith("network")) {
        const iface = m.identifier || "unknown";
        if (!newNetworkStats[iface]) newNetworkStats[iface] = {};
        if (m.metric_type === "network_in") newNetworkStats[iface].in = m;
        else newNetworkStats[iface].out = m;
        networkChanged = true;
      } else if (m.metric_type === "uptime") {
        liveLatestMetrics.uptime = m;
      }
    });

    if (hasDisk) liveLatestMetrics.disk = newDiskMetrics;
    else Object.assign(liveLatestMetrics.disk, newDiskMetrics);

    if (hasCustom) liveLatestMetrics.custom = newCustomMetrics;
    else Object.assign(liveLatestMetrics.custom, newCustomMetrics);

    if (hasDatabase) liveLatestMetrics.database = newDatabaseMetrics;
    else Object.assign(liveLatestMetrics.database, newDatabaseMetrics);

    if (networkChanged) {
      if (hasNetwork) {
        for (const key in liveNetworkStats) delete liveNetworkStats[key];
      }
      Object.assign(liveNetworkStats, newNetworkStats);
    }
  }
};

const setupDeviceRoom = (id) => {
  if (!id) return;
  const newRoom = `room:device:${id}`;
  if (currentDeviceRoom === newRoom) return;
  if (currentDeviceRoom) {
    leave(currentDeviceRoom);
  }
  currentDeviceRoom = newRoom;
  connect();
  join(newRoom).on("device.updated", handleDeviceUpdated);
};

watch(
  () => route.params.id,
  (newId) => {
    if (newId) {
      fetchData();
      setupDeviceRoom(newId);
    }
  },
  { immediate: true },
);

onMounted(() => {
  timer = setInterval(() => {
    currentTime.value = Date.now();
  }, 1000);

  if (route.params.id) {
    setupDeviceRoom(route.params.id);
  }
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const pollNow = async () => {
  isPolling.value = true;
  try {
    await axios.post(`/devices/${device.value.id}/poll`);
  } catch (err) {
  } finally {
    isPolling.value = false;
  }
};

const updateAgent = async () => {
  updatingAgent.value = true;
  try {
    const res = await axios.post(`/devices/${device.value.id}/agent-update`);
    monitoringStore.showSnackbar(
      res.message || "Agent update triggered successfully",
      "success",
    );
    updateConfirmDialog.value = false;
  } catch (err) {
    monitoringStore.showSnackbar(
      err.message || "Failed to update agent",
      "error",
    );
  } finally {
    updatingAgent.value = false;
  }
};

const deleteDevice = async () => {
  deleteLoading.value = true;
  try {
    await deviceService.delete(device.value.id);
    deleteDialog.value = false;
    router.push({ name: "devices.index" });
  } catch (err) {
  } finally {
    deleteLoading.value = false;
  }
};

const reScanDocker = async () => {
  reScanningDocker.value = true;
  try {
    const res = await axios.post(`/devices/${device.value.id}/docker/verify`);
    // UnifiedResponse structure: { status, data: { hasDocker }, message }
    if (res.data?.hasDocker) {
      if (device.value) device.value.has_docker = true;
    } else {
      monitoringStore.showSnackbar("Docker still not detected.", "warning");
    }
  } catch (err) {
    monitoringStore.showSnackbar(
      err.response?.data?.message || "Failed to scan for Docker",
      "error",
    );
  } finally {
    reScanningDocker.value = false;
  }
};

const toggleDeviceStatus = async () => {
  toggleLoading.value = true;
  try {
    const updated = await deviceService.toggleStatus(device.value.id);
    device.value.status = updated.status;
  } catch (err) {
  } finally {
    toggleLoading.value = false;
  }
};

provide("deviceContext", {
  device,
  liveLatestMetrics,
  cpuChartData,
  memoryChartData,
  activeUsersChartData,
  deviceChartOptions,
  activeUsersChartOptions,
  liveIncidents,
  isPolling,
  liveNetworkStats,
  predictionHistory,
  currentTime,
  pollNow,
});
</script>

<template>
  <div>
    <!-- ─── Loading skeleton ──────────────────────────────────────── -->
    <div v-if="loading" class="device-skeleton">
      <div class="device-skeleton__header">
        <v-skeleton-loader type="avatar" width="48" height="48" class="mr-4" />
        <div style="flex: 1">
          <v-skeleton-loader type="heading" class="mb-2" />
          <v-skeleton-loader type="text" width="200" />
        </div>
      </div>
      <div class="device-skeleton__body">
        <div class="device-skeleton__main">
          <v-skeleton-loader type="card" class="mb-4" />
          <v-skeleton-loader type="card" />
        </div>
        <div class="device-skeleton__side">
          <v-skeleton-loader type="card" class="mb-4" height="280" />
          <v-skeleton-loader type="card" height="180" />
        </div>
      </div>
    </div>

    <!-- ─── Main content ──────────────────────────────────────────── -->
    <div v-else-if="device">
      <!-- Hero header -->
      <div class="device-hero">
        <button
          class="device-hero__back"
          @click="router.push({ name: 'devices.index' })"
        >
          <v-icon size="18">mdi-arrow-left</v-icon>
        </button>

        <!-- Avatar -->
        <div
          class="device-hero__avatar"
          :class="`device-hero__avatar--${getEffectiveStatus(device)}`"
        >
          <v-icon size="22" color="white">{{ protocolIcon }}</v-icon>
          <span
            class="device-hero__ping"
            :class="`device-hero__ping--${getEffectiveStatus(device)}`"
          ></span>
        </div>

        <!-- Title block -->
        <div class="device-hero__info">
          <div class="device-hero__row">
            <h1 class="device-hero__name">{{ device.name }}</h1>
            <span
              class="device-status-badge"
              :class="`device-status-badge--${getEffectiveStatus(device)}`"
            >
              {{ getEffectiveStatus(device) }}
            </span>
            <span
              v-if="hasAcknowledgedIssues(device)"
              class="device-status-badge device-status-badge--warning"
            >
              <v-icon start size="11">mdi-eye-check</v-icon>
              Acknowledged Issues
            </span>
            <span class="device-proto-badge">
              <v-icon size="11">{{ protocolIcon }}</v-icon>
              {{ protocolLabel }}
            </span>
            <span v-if="isConnected" class="device-live-badge">
              <span class="device-live-badge__dot"></span>
              Live
            </span>
          </div>
          <div class="device-hero__meta">
            <span
              ><v-icon size="13" class="mr-1">mdi-ip-network</v-icon
              >{{ device.ip_address }}</span
            >
            <span v-if="liveLatestMetrics.last_polled_at" class="ml-3">
              <v-icon size="13" class="mr-1">mdi-clock-outline</v-icon>
              Polled {{ formatRelativeTime(liveLatestMetrics.last_polled_at) }}
            </span>
            <span v-if="device.sys_location" class="ml-3">
              <v-icon size="13" class="mr-1">mdi-map-marker-outline</v-icon
              >{{ device.sys_location }}
            </span>
          </div>
        </div>

        <!-- Actions -->
        <div class="device-hero__actions">
          <v-btn
            v-if="latest_forensic_id"
            color="error"
            variant="flat"
            size="small"
            rounded="lg"
            class="pulse-btn"
            @click="
              router.push({
                name: 'incidents.forensic',
                params: { id: latest_forensic_id },
              })
            "
          >
            <v-icon start size="14">mdi-magnify-scan</v-icon>Incident Report
          </v-btn>
          <v-btn
            v-if="device.connection_type === 'local_agent'"
            color="warning"
            variant="flat"
            size="small"
            rounded="lg"
            :loading="updatingAgent"
            @click="updateConfirmDialog = true"
          >
            <v-icon start size="14">mdi-update</v-icon>Update Agent
          </v-btn>
          <v-btn
            variant="tonal"
            :color="device.status === 'disabled' ? 'success' : 'warning'"
            size="small"
            rounded="lg"
            :loading="toggleLoading"
            @click="toggleDeviceStatus"
          >
            <v-icon start size="14">{{
              device.status === "disabled"
                ? "mdi-play-outline"
                : "mdi-pause-outline"
            }}</v-icon>
            {{ device.status === "disabled" ? "Enable" : "Disable" }}
          </v-btn>
          <v-btn
            variant="tonal"
            size="small"
            rounded="lg"
            @click="
              router.push({ name: 'devices.edit', params: { id: device.id } })
            "
          >
            <v-icon start size="14">mdi-pencil-outline</v-icon>Edit
          </v-btn>
          <v-btn
            variant="tonal"
            color="error"
            size="small"
            rounded="lg"
            @click="deleteDialog = true"
          >
            <v-icon size="16">mdi-delete-outline</v-icon>
          </v-btn>
        </div>
      </div>

      <!-- ─── Body: tabs + sidebar ─────────────────────────────────── -->
      <div class="device-body">
        <!-- Left: tabs + router-view -->
        <div class="device-body__main">
          <!-- Custom tab bar -->
          <div class="device-tabs-container">
            <div class="device-tabs">
              <router-link
                :to="{
                  name: 'devices.show.overview',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.overview',
                }"
              >
                <v-icon size="14">mdi-view-dashboard-outline</v-icon>
                Overview
              </router-link>
              <router-link
                v-if="
                  authStore.hasFeature('AI') ||
                  authStore.hasFeature('Forensics')
                "
                :to="{
                  name: 'devices.show.ai-history',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active':
                    route.name === 'devices.show.ai-history',
                }"
              >
                <v-icon size="14">mdi-robot-outline</v-icon>
                AI History
              </router-link>
              <div
                v-else
                class="device-tab device-tab--locked"
                @click="router.push({ name: 'settings.plans' })"
              >
                <v-icon size="14">mdi-lock-outline</v-icon>
                AI History
              </div>

              <router-link
                :to="{
                  name: 'devices.show.connections',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active':
                    route.name === 'devices.show.connections',
                }"
              >
                <v-icon size="14">mdi-account-network-outline</v-icon>
                Connections
              </router-link>

              <router-link
                v-if="
                  authStore.hasFeature('Database') &&
                  (device?.db_monitor || device?.databases?.length > 0)
                "
                :to="{
                  name: 'devices.show.database',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.database',
                }"
              >
                <v-icon size="14">mdi-database</v-icon>
                Database
              </router-link>
              <div
                v-else-if="device?.db_monitor || device?.databases?.length > 0"
                class="device-tab device-tab--locked"
                @click="router.push({ name: 'settings.plans' })"
              >
                <v-icon size="14">mdi-lock-outline</v-icon>
                Database
              </div>

              <router-link
                v-if="authStore.hasFeature('Docker')"
                :to="{
                  name: 'devices.show.docker',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.docker',
                }"
              >
                <v-icon size="14">mdi-docker</v-icon>
                Docker
                <v-chip
                  v-if="!device?.has_docker"
                  size="x-small"
                  color="warning"
                  class="ml-1"
                  variant="flat"
                  >Not Found</v-chip
                >
              </router-link>
              <div
                v-else
                class="device-tab device-tab--locked"
                @click="router.push({ name: 'settings.plans' })"
              >
                <v-icon size="14">mdi-lock-outline</v-icon>
                Docker
              </div>

              <router-link
                :to="{
                  name: 'devices.show.history',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.history',
                }"
              >
                <v-icon size="14">mdi-chart-timeline-variant</v-icon>
                History
              </router-link>

              <router-link
                v-if="
                  device?.connection_type === 'local_agent' ||
                  device?.connection_type === 'winrm'
                "
                :to="{
                  name: 'devices.show.logs',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.logs',
                }"
              >
                <v-icon size="14">mdi-text-box-outline</v-icon>
                Logs
              </router-link>

              <router-link
                :to="{
                  name: 'devices.show.network',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.network',
                }"
              >
                <v-icon size="14">mdi-lan</v-icon>
                Network
              </router-link>

              <router-link
                :to="{
                  name: 'devices.show.processes',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active': route.name === 'devices.show.processes',
                }"
              >
                <v-icon size="14">mdi-application-cog-outline</v-icon>
                Processes
              </router-link>

              <!-- Webservers Tab -->
              <router-link
                v-if="authStore.hasFeature('Webservers')"
                :to="{
                  name: 'devices.show.webservers',
                  params: { id: route.params.id },
                }"
                class="device-tab"
                :class="{
                  'device-tab--active':
                    route.name === 'devices.show.webservers',
                }"
              >
                <v-icon size="14">mdi-server-network</v-icon>
                Webservers
              </router-link>
              <div
                v-else
                class="device-tab device-tab--locked"
                @click="router.push({ name: 'settings.plans' })"
              >
                <v-icon size="14">mdi-lock-outline</v-icon>
                Webservers
              </div>
            </div>
          </div>

          <!-- Tab content -->
          <div class="device-tab-content">
            <template
              v-if="route.name === 'devices.show.docker' && !device?.has_docker"
            >
              <div class="docker-empty-state">
                <v-icon size="64" color="orange-lighten-3" class="mb-4"
                  >mdi-docker</v-icon
                >
                <h3 class="text-h6 mb-2">Docker not detected on this host</h3>
                <p class="text-body-2 text-medium-emphasis mb-6">
                  We couldn't find a running Docker daemon on this server via
                  {{ protocolLabel }}. If you just installed Docker, click the
                  button below to re-scan.
                </p>
                <v-btn
                  color="primary"
                  variant="flat"
                  rounded="lg"
                  prepend-icon="mdi-magnify-scan"
                  :loading="reScanningDocker"
                  @click="reScanDocker"
                >
                  Re-scan for Docker
                </v-btn>
              </div>
            </template>
            <router-view v-else />
          </div>
        </div>

        <!-- Right: sidebar -->
        <aside class="device-sidebar">
          <!-- System Info card -->
          <div class="dinfo-card">
            <div class="dinfo-card__header">
              <v-icon size="15" color="primary">mdi-information-outline</v-icon>
              System Information
            </div>
            <div class="dinfo-card__body">
              <div class="dinfo-row">
                <span class="dinfo-row__label">IP Address</span>
                <span class="dinfo-row__value mono">{{
                  device.ip_address || "—"
                }}</span>
              </div>
              <div class="dinfo-row">
                <span class="dinfo-row__label">System Name</span>
                <span class="dinfo-row__value">{{
                  device.sys_name || "—"
                }}</span>
              </div>
              <div class="dinfo-row">
                <span class="dinfo-row__label">Location</span>
                <span class="dinfo-row__value">{{
                  device.sys_location || "—"
                }}</span>
              </div>
              <div class="dinfo-row">
                <span class="dinfo-row__label">Uptime</span>
                <span class="dinfo-row__value accent">
                  {{
                    formatValue(
                      "uptime",
                      null,
                      liveLatestMetrics.uptime,
                      currentTime,
                    )
                  }}
                </span>
              </div>
              <div class="dinfo-row dinfo-row--full" v-if="device.sys_descr">
                <span class="dinfo-row__label">Description</span>
                <span class="dinfo-row__value dinfo-row__value--descr">{{
                  device.sys_descr
                }}</span>
              </div>
              <div class="dinfo-row">
                <span class="dinfo-row__label">Poll Interval</span>
                <span class="dinfo-row__value"
                  >{{ device.polling_interval || 60 }}s</span
                >
              </div>
            </div>
          </div>

          <!-- Hardware card -->
          <div class="dinfo-card" v-if="device.spec">
            <div class="dinfo-card__header">
              <v-icon size="15" color="primary">mdi-chip</v-icon>
              Hardware Specs
            </div>
            <div class="dinfo-card__body">
              <!-- OS banner -->
              <div class="dinfo-os-banner" v-if="device.spec.os_name">
                <v-icon size="16" class="mr-2">{{ osIcon }}</v-icon>
                <span
                  >{{ device.spec.os_name }} {{ device.spec.os_version }}</span
                >
              </div>
              <!-- Spec pills -->
              <div class="dinfo-spec-grid">
                <div class="dinfo-spec" v-if="device.spec.cpu_cores">
                  <v-icon size="14">mdi-cpu-64-bit</v-icon>
                  <span class="dinfo-spec__val">{{
                    device.spec.cpu_cores
                  }}</span>
                  <span class="dinfo-spec__unit">cores</span>
                </div>
                <div class="dinfo-spec" v-if="device.spec.ram_total_gb">
                  <v-icon size="14">mdi-memory</v-icon>
                  <span class="dinfo-spec__val">{{
                    device.spec.ram_total_gb
                  }}</span>
                  <span class="dinfo-spec__unit">GB RAM</span>
                </div>
                <div class="dinfo-spec" v-if="device.spec.storage_total_gb">
                  <v-icon size="14">mdi-harddisk</v-icon>
                  <span class="dinfo-spec__val">{{
                    device.spec.storage_total_gb
                  }}</span>
                  <span class="dinfo-spec__unit">GB disk</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Protocol card -->
          <div class="dinfo-card">
            <div class="dinfo-card__header">
              <v-icon size="15" color="primary">{{ protocolIcon }}</v-icon>
              Protocol Settings
            </div>
            <div class="dinfo-card__body">
              <div class="dinfo-row">
                <span class="dinfo-row__label">Protocol</span>
                <span class="dinfo-row__value accent">{{ protocolLabel }}</span>
              </div>
              <div class="dinfo-row" v-if="device.connection_type === 'snmp'">
                <span class="dinfo-row__label">SNMP Version</span>
                <span class="dinfo-row__value mono"
                  >v{{ device.snmp_version }}</span
                >
              </div>
              <div class="dinfo-row" v-if="device.connection_type === 'snmp'">
                <span class="dinfo-row__label">Community</span>
                <span class="dinfo-row__value">••••••••</span>
              </div>
            </div>
          </div>

          <!-- Live metric pills -->
          <div
            class="dinfo-card"
            v-if="
              liveLatestMetrics.cpu ||
              liveLatestMetrics.memory ||
              liveLatestMetrics.disk
            "
          >
            <div class="dinfo-card__header">
              <v-icon size="15" color="primary">mdi-pulse</v-icon>
              Live Metrics
            </div>
            <div class="dinfo-card__body">
              <div v-if="liveLatestMetrics.cpu" class="dinfo-metric">
                <div class="dinfo-metric__top">
                  <span class="dinfo-metric__label">CPU</span>
                  <span
                    class="dinfo-metric__val"
                    :class="`dinfo-metric__val--${getMetricColor(parseFloat(liveLatestMetrics.cpu.value))}`"
                  >
                    {{ parseFloat(liveLatestMetrics.cpu.value).toFixed(1) }}%
                  </span>
                </div>
                <div class="dinfo-metric__bar">
                  <div
                    class="dinfo-metric__fill"
                    :class="`dinfo-metric__fill--${getMetricColor(parseFloat(liveLatestMetrics.cpu.value))}`"
                    :style="{
                      width: `${Math.min(parseFloat(liveLatestMetrics.cpu.value), 100)}%`,
                    }"
                  ></div>
                </div>
              </div>
              <div v-if="liveLatestMetrics.memory" class="dinfo-metric mt-3">
                <div class="dinfo-metric__top">
                  <span class="dinfo-metric__label">Memory</span>
                  <span
                    class="dinfo-metric__val"
                    :class="`dinfo-metric__val--${getMetricColor(parseFloat(liveLatestMetrics.memory.value))}`"
                  >
                    {{ parseFloat(liveLatestMetrics.memory.value).toFixed(1) }}%
                  </span>
                </div>
                <div class="dinfo-metric__bar">
                  <div
                    class="dinfo-metric__fill"
                    :class="`dinfo-metric__fill--${getMetricColor(parseFloat(liveLatestMetrics.memory.value))}`"
                    :style="{
                      width: `${Math.min(parseFloat(liveLatestMetrics.memory.value), 100)}%`,
                    }"
                  ></div>
                </div>
              </div>

              <div
                v-if="overallDiskPercentage !== null"
                class="dinfo-metric mt-3"
              >
                <div class="dinfo-metric__top">
                  <span class="dinfo-metric__label">Disk</span>
                  <span
                    class="dinfo-metric__val"
                    :class="`dinfo-metric__val--${getMetricColor(overallDiskPercentage)}`"
                  >
                    {{ overallDiskPercentage.toFixed(1) }}%
                  </span>
                </div>
                <div class="dinfo-metric__bar">
                  <div
                    class="dinfo-metric__fill"
                    :class="`dinfo-metric__fill--${getMetricColor(overallDiskPercentage)}`"
                    :style="{
                      width: `${Math.min(overallDiskPercentage, 100)}%`,
                    }"
                  ></div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- ─── Dialogs ─────────────────────────────────────────────────── -->
    <ConfirmDialog
      v-model="deleteDialog"
      title="Delete Device?"
      :message="`Delete '${device?.name}'? All historical data will be permanently lost.`"
      confirm-text="Delete"
      confirm-color="error"
      :loading="deleteLoading"
      @confirm="deleteDevice"
    />

    <ConfirmDialog
      v-model="updateConfirmDialog"
      title="Update Agent?"
      message="The agent service will restart and may be temporarily unavailable during the update."
      confirm-text="Update Now"
      confirm-color="warning"
      :loading="updatingAgent"
      @confirm="updateAgent"
    />
  </div>
</template>

<style scoped>
/* ─── Loading skeleton ─────────────────────────────────── */
.device-skeleton {
  padding: 4px;
}
.device-skeleton__header {
  display: flex;
  align-items: center;
  margin-bottom: 32px;
}
.device-skeleton__body {
  display: flex;
  gap: 24px;
}
.device-skeleton__main {
  flex: 1;
}
.device-skeleton__side {
  width: 300px;
}

@media (max-width: 960px) {
  .device-skeleton__header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
  .device-skeleton__body {
    flex-direction: column;
  }
  .device-skeleton__side {
    width: 100%;
  }
}

/* ─── Hero header ──────────────────────────────────────── */
.device-hero {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-bottom: 28px;
  padding-bottom: 24px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

@media (max-width: 768px) {
  .device-hero {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
}

.device-hero__back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  cursor: pointer;
  color: rgba(var(--v-theme-on-surface), 0.6);
  flex-shrink: 0;
  transition: all 0.15s;
}
.device-hero__back:hover {
  background: rgba(var(--v-theme-on-surface), 0.09);
  color: rgba(var(--v-theme-on-surface), 0.9);
}
.device-hero__avatar--unknown {
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.device-hero__avatar--disabled {
  background: #64748b;
  color: white;
}

.docker-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 64px 24px;
  text-align: center;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 16px;
  margin: 24px;
}

/* Avatar with ping */
.device-hero__avatar {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.device-hero__avatar--online {
  background: linear-gradient(135deg, #059669 0%, #10b981 100%);
}
.device-hero__avatar--offline {
  background: linear-gradient(135deg, #6b7280 0%, #9ca3af 100%);
}
.device-hero__avatar--warning {
  background: linear-gradient(135deg, #d97706 0%, #f59e0b 100%);
}
.device-hero__avatar--critical {
  background: linear-gradient(135deg, #dc2626 0%, #f87171 100%);
}

.device-hero__ping {
  position: absolute;
  bottom: -3px;
  right: -3px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid rgb(var(--v-theme-background));
}
.device-hero__ping--online {
  background: #10b981;
  animation: ping-green 2s infinite;
}
.device-hero__ping--offline {
  background: #6b7280;
}
.device-hero__ping--warning {
  background: #f59e0b;
  animation: ping-yellow 2s infinite;
}
.device-hero__ping--critical {
  background: #f87171;
  animation: ping-red 1.5s infinite;
}
.device-hero__ping--disabled {
  display: none;
}

/* Info block */
.device-hero__info {
  flex: 1;
  min-width: 0;
}

.device-hero__row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.device-hero__name {
  font-size: 1.35rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.95);
  letter-spacing: -0.02em;
}

.device-hero__meta {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.device-hero__meta > span {
  display: flex;
  align-items: center;
}

@media (max-width: 600px) {
  .device-hero__row {
    gap: 6px;
  }
  .device-hero__name {
    font-size: 1.15rem;
    width: 100%;
    margin-bottom: 4px;
  }
  .device-hero__meta {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    font-size: 0.72rem;
  }
  .device-hero__meta > span {
    background: rgba(var(--v-theme-on-surface), 0.05);
    padding: 2px 8px;
    border-radius: 6px;
  }
}

/* Status badge */
.device-status-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 3px 9px;
  border-radius: 6px;
}
.device-status-badge--online {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}
.device-status-badge--offline {
  background: rgba(107, 114, 128, 0.12);
  color: #9ca3af;
}
.device-status-badge--warning {
  background: rgba(245, 158, 11, 0.12);
  color: #f59e0b;
}
.device-status-badge--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.device-status-badge--disabled {
  background: rgba(100, 116, 139, 0.12);
  color: #64748b;
}

/* Protocol badge */
.device-proto-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 3px 9px;
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}

/* Live badge */
.device-live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 3px 9px;
  border-radius: 6px;
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}
.device-live-badge__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  animation: ping-green 1.5s infinite;
}

/* Actions */
.device-hero__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 768px) {
  .device-hero__actions {
    width: 100%;
    justify-content: flex-start;
  }
}

@media (max-width: 480px) {
  .device-hero__actions {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: 100%;
  }
  .device-hero__actions > .v-btn {
    width: 100%;
    margin: 0 !important;
  }
}

/* Pulse button for incident report */
.pulse-btn {
  animation: pulse-red 2s infinite;
}

/* ─── Body layout ──────────────────────────────────────── */
.device-body {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 24px;
  align-items: start;
}

@media (max-width: 1100px) {
  .device-body {
    grid-template-columns: 1fr;
    gap: 20px;
  }
  .device-sidebar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
  }
}

.device-body__main {
  min-width: 0;
}

@media (max-width: 640px) {
  .device-sidebar {
    grid-template-columns: 1fr;
  }
  .device-hero__back {
    margin-bottom: 4px;
  }
}

/* ─── Custom tabs ──────────────────────────────────────── */
.device-tabs-container {
  position: relative;
  margin-bottom: 20px;
}
.device-tabs-container::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  width: 40px;
  height: 100%;
  background: linear-gradient(
    to left,
    rgb(var(--v-theme-background)),
    transparent
  );
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.3s;
}

@media (max-width: 600px) {
  .device-tabs-container::after {
    opacity: 1;
  }
}

.device-tabs {
  display: flex;
  gap: 4px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 12px;
  padding: 4px;
  overflow-x: auto;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
}

.device-tabs::-webkit-scrollbar {
  display: none;
}

.device-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 9px;
  font-size: 0.82rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.4);
  text-decoration: none;
  white-space: nowrap;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.device-tab:hover {
  color: rgba(var(--v-theme-on-surface), 0.8);
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.device-tab--active {
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-primary));
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.device-tab--locked {
  opacity: 0.6;
  cursor: pointer;
  background: #f5f5f5 !important;
  color: #9e9e9e !important;
}

.device-tab--locked:hover {
  background: #eeeeee !important;
  color: rgb(var(--v-theme-primary)) !important;
}

@media (max-width: 600px) {
  .device-tab {
    padding: 7px 12px;
    font-size: 0.78rem;
  }
}

/* ─── Sidebar cards ────────────────────────────────────── */
.device-sidebar {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dinfo-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
}

.dinfo-card__header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.5);
  padding: 12px 16px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.dinfo-card__body {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dinfo-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dinfo-row--full {
  flex-direction: column;
  gap: 4px;
}

.dinfo-row__label {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
  white-space: nowrap;
  flex-shrink: 0;
}

.dinfo-row__value {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.8);
  text-align: right;
  word-break: break-word;
}
.dinfo-row__value.mono {
  font-family: monospace;
  font-size: 0.78rem;
}
.dinfo-row__value.accent {
  color: rgb(var(--v-theme-primary));
}
.dinfo-row__value--descr {
  text-align: left;
  font-size: 0.75rem;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.5);
  line-height: 1.5;
}

/* Hardware */
.dinfo-os-banner {
  display: flex;
  align-items: center;
  background: rgba(var(--v-theme-primary), 0.07);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.7);
  margin-bottom: 4px;
}

.dinfo-spec-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.dinfo-spec {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-radius: 10px;
  padding: 10px 6px;
  text-align: center;
}
.dinfo-spec .v-icon {
  color: rgba(var(--v-theme-on-surface), 0.4);
}
.dinfo-spec__val {
  font-size: 0.9rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.85);
}
.dinfo-spec__unit {
  font-size: 0.62rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.35);
  text-transform: uppercase;
}

/* Live metric bars */
.dinfo-metric__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.dinfo-metric__label {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-weight: 600;
}
.dinfo-metric__val {
  font-size: 0.8rem;
  font-weight: 700;
}
.dinfo-metric__val--success {
  color: #10b981;
}
.dinfo-metric__val--warning {
  color: #f59e0b;
}
.dinfo-metric__val--error {
  color: #f87171;
}

.dinfo-metric__bar {
  height: 5px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
  overflow: hidden;
}
.dinfo-metric__fill {
  height: 100%;
  border-radius: 100px;
  transition: width 0.6s ease;
}
.dinfo-metric__fill--success {
  background: #10b981;
}
.dinfo-metric__fill--warning {
  background: #f59e0b;
}
.dinfo-metric__fill--error {
  background: #f87171;
}

/* ─── Animations ───────────────────────────────────────── */
@keyframes ping-green {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.5);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(16, 185, 129, 0);
  }
}
@keyframes ping-yellow {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.5);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(245, 158, 11, 0);
  }
}
@keyframes ping-red {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.5);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(248, 113, 113, 0);
  }
}
@keyframes pulse-red {
  0% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.5);
  }
  70% {
    box-shadow: 0 0 0 8px rgba(248, 113, 113, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0);
  }
}
</style>

<script setup>
import { computed, ref, reactive, onMounted, onUnmounted } from "vue";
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

import DeviceProcesses from "./partials/DeviceProcesses.vue";
import DeviceNetwork from "./partials/DeviceNetwork.vue";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useChartOptions } from "@composables/useChartOptions";
import { deviceService } from "@api";
import axios from "@utils/axios";
import socket from "@utils/socket";
import { formatTimeOnly, formatRelativeTime } from "@utils/format";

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
const { getStatusColor, getSeverityColor, getMetricColor } = useDeviceStatus();
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();

const device = ref(null);
const loading = ref(true);
const activeTab = ref("overview");
const isConnected = ref(false);
const isPolling = ref(false);

const currentTime = ref(moment());
let timer = null;

const deleteDialog = ref(false);

const liveLatestMetrics = reactive({
  cpu: null,
  memory: null,
  disk: {},
  custom: {},
  uptime: null,
  lastPolledAt: null,
});
const latestForensicId = ref(null);
const liveIncidents = ref([]);
const liveNetworkStats = reactive({});
const history = reactive({ cpu: [], memory: [], disk: {} });
const metricsLog = ref([]);

const deviceChartOptions = computed(() => ({
  ...baseLineOptions.value,
  scales: {
    ...baseLineOptions.value.scales,
    y: {
      ...baseLineOptions.value.scales.y,
    },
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

const fetchData = async () => {
  try {
    const id = route.params.id;
    const [devRes, metricsRes, incidentsRes] = await Promise.all([
      deviceService.getById(id),
      axios.get(`/devices/${id}/metrics?minutes=60`),
      axios.get(`/incidents?device=${id}&status=open`),
    ]);

    device.value = devRes.device;
    liveIncidents.value = devRes.incidents || incidentsRes.data;

    // Process initial metrics for charts
    if (metricsRes.data) {
      history.cpu =
        metricsRes.data.cpu?.map((m) => [
          moment(m.collected_at).valueOf(),
          m.value,
        ]) || [];
      history.memory =
        metricsRes.data.memory?.map((m) => [
          moment(m.collected_at).valueOf(),
          m.value,
        ]) || [];
      // Set latest metrics
      if (metricsRes.data.latest) {
        liveLatestMetrics.cpu = metricsRes.data.latest.cpu;
        liveLatestMetrics.memory = metricsRes.data.latest.memory;
        liveLatestMetrics.uptime = metricsRes.data.latest.uptime;

        const latestTs =
          metricsRes.data.latest.cpu?.collected_at ||
          metricsRes.data.latest.memory?.collected_at ||
          metricsRes.data.latest.uptime?.collected_at;

        if (latestTs) {
          liveLatestMetrics.lastPolledAt = latestTs;
        }

        // Disk metrics require special mapped keys since they come as an object of partitions
        if (metricsRes.data.latest.disk) {
          Object.assign(liveLatestMetrics.disk, metricsRes.data.latest.disk);
        }
        if (metricsRes.data.latest.custom) {
          Object.assign(
            liveLatestMetrics.custom,
            metricsRes.data.latest.custom,
          );
        }
      }
    }
    latestForensicId.value = devRes.latestForensicId;
  } catch (err) {
    if (err.response?.status === 404) {
      router.push({ name: "devices.index" });
      return;
    }
    console.error("Failed to fetch device details:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();

  timer = setInterval(() => {
    currentTime.value = moment();
  }, 1000);

  socket.on("connect", () => {
    isConnected.value = true;
  });
  socket.on("disconnect", () => {
    isConnected.value = false;
  });

  const deviceId = route.params.id;
  socket.emit("join", `device.${deviceId}`);

  socket.on(`device.${deviceId}.updated`, (event) => {
    const timeStr = formatTimeOnly(moment());
    const newLog = {
      id: moment().valueOf(),
      time: timeStr,
      cpu: null,
      memory: null,
      disk: {},
    };

    const metricsArray = event.raw_metrics || event.metrics || [];
    if (Array.isArray(metricsArray)) {
      metricsArray.forEach((m) => {
        if (m.metricType === "cpu") newLog.cpu = m.value;
        if (m.metricType === "memory") newLog.memory = m.value;
        if (m.metricType === "disk" && m.identifier) {
          newLog.disk[m.identifier] = m;
        }
      });
    }

    metricsLog.value.unshift(newLog);
    if (metricsLog.value.length > 10) metricsLog.value.pop();
    isConnected.value = true;
    if (event.status && device.value) device.value.status = event.status;
    if (event.device_data && device.value) {
      if (event.device_data.sys_name !== undefined)
        device.value.sys_name = event.device_data.sys_name;
      if (event.device_data.sys_location !== undefined)
        device.value.sys_location = event.device_data.sys_location;
      if (event.device_data.sys_descr !== undefined)
        device.value.sys_descr = event.device_data.sys_descr;
      if (event.device_data.ip_address !== undefined)
        device.value.ip_address = event.device_data.ip_address;
      if (event.device_data.spec !== undefined)
        device.value.spec = event.device_data.spec;
    }

    const metricsArray2 = event.raw_metrics || event.metrics || [];
    if (Array.isArray(metricsArray2) && metricsArray2.length > 0) {
      const ts = event.updated_at
        ? moment(event.updated_at).valueOf()
        : moment().valueOf();

      liveLatestMetrics.lastPolledAt = ts;

      const hasDisk = metricsArray2.some((m) => m.metricType === "disk");
      const hasCustom = metricsArray2.some((m) => m.metricType === "custom");
      const hasNetwork = metricsArray2.some((m) =>
        m.metricType?.startsWith("network"),
      );

      const newDiskMetrics = hasDisk ? {} : { ...liveLatestMetrics.disk };
      const newCustomMetrics = hasCustom ? {} : { ...liveLatestMetrics.custom };
      const newNetworkStats = hasNetwork ? {} : { ...liveNetworkStats };
      let networkChanged = hasNetwork;

      const oneHourAgo = ts - 60 * 60 * 1000;

      metricsArray2.forEach((m) => {
        if (m.metadata && typeof m.metadata === "string") {
          try {
            m.metadata = JSON.parse(m.metadata);
          } catch (e) {
            console.warn("Failed to parse metric metadata", e);
          }
        }

        if (m.metricType === "cpu") {
          liveLatestMetrics.cpu = m;
          history.cpu.push([ts, m.value]);
          while (history.cpu.length > 0 && history.cpu[0][0] < oneHourAgo)
            history.cpu.shift();
        } else if (m.metricType === "memory") {
          liveLatestMetrics.memory = m;
          history.memory.push([ts, m.value]);
          while (history.memory.length > 0 && history.memory[0][0] < oneHourAgo)
            history.memory.shift();
        } else if (m.metricType === "disk" && m.identifier) {
          newDiskMetrics[m.identifier] = m;
        } else if (m.metricType === "custom" && m.identifier) {
          newCustomMetrics[m.identifier] = m;
        } else if (m.metricType && m.metricType.startsWith("network")) {
          const iface = m.identifier || "unknown";
          if (!newNetworkStats[iface]) newNetworkStats[iface] = {};
          if (m.metricType === "network_in") newNetworkStats[iface].in = m;
          else newNetworkStats[iface].out = m;
          networkChanged = true;
        } else if (m.metricType === "uptime") {
          liveLatestMetrics.uptime = m;
        }
      });

      if (hasDisk) liveLatestMetrics.disk = newDiskMetrics;
      else Object.assign(liveLatestMetrics.disk, newDiskMetrics);

      if (hasCustom) liveLatestMetrics.custom = newCustomMetrics;
      else Object.assign(liveLatestMetrics.custom, newCustomMetrics);

      if (networkChanged) {
        if (hasNetwork) {
          for (const key in liveNetworkStats) delete liveNetworkStats[key];
        }
        Object.assign(liveNetworkStats, newNetworkStats);
      }
    }
  });
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
  if (device.value) {
    const deviceId = device.value.id;

    socket.off(`device.${deviceId}.updated`);
    socket.emit("leave", `device.${deviceId}`);
  }
});

const pollNow = async () => {
  isPolling.value = true;
  try {
    await axios.post(`/devices/${device.value.id}/poll`);
  } catch (err) {
    console.error("Poll failed:", err);
  } finally {
    isPolling.value = false;
  }
};

const deleteDevice = async () => {
  try {
    await deviceService.delete(device.value.id);
    deleteDialog.value = false;
    router.push({ name: "devices.index" });
  } catch (err) {
    console.error("Delete failed:", err);
  }
};

const formatValue = (type, value) => {
  if (type === "uptime") {
    const uptimeData = liveLatestMetrics.uptime;
    if (
      !uptimeData ||
      uptimeData.value === null ||
      uptimeData.value === undefined
    )
      return "—";

    const baseValue = Number(uptimeData.value);
    if (isNaN(baseValue)) return "—";

    const collectedAt = moment(
      uptimeData.collectedAt || uptimeData.collected_at || uptimeData.timestamp,
    ).valueOf();

    if (isNaN(collectedAt)) return "—";

    const elapsed = Math.floor(
      (currentTime.value.valueOf() - collectedAt) / 1000,
    );
    const currentUptime = Math.max(0, baseValue + elapsed);

    const months = Math.floor(currentUptime / 2592000); // 30 days
    const days = Math.floor((currentUptime % 2592000) / 86400);
    const hours = Math.floor((currentUptime % 86400) / 3600);
    const minutes = Math.floor((currentUptime % 3600) / 60);

    const parts = [];
    if (months > 0) parts.push(`${months}mo`);
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0 || parts.length > 0) parts.push(`${hours}h`);
    parts.push(`${minutes}m`);

    return parts.join(" ");
  }
  if (value === null || value === undefined) return "—";
  return `${parseFloat(value).toFixed(1)}%`;
};

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
};

const formatDiskSpace = (metadataStr) => {
  if (!metadataStr) return "";
  let meta = metadataStr;
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch (e) {
      return "";
    }
  }

  if (meta.total_kb !== undefined) {
    const usedBytes = (Number(meta.used_kb) || 0) * 1024;
    const totalBytes = (Number(meta.total_kb) || 0) * 1024;
    return `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)}`;
  }

  if (meta.total_blocks !== undefined) {
    const blockSize = Number(meta.allocation_units) || 4096;
    const usedBytes = (Number(meta.used_blocks) || 0) * blockSize;
    const totalBytes = (Number(meta.total_blocks) || 0) * blockSize;
    return `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)}`;
  }

  if (meta.total !== undefined && meta.used !== undefined) {
    const total = Number(meta.total);
    const used = Number(meta.used);
    return `${formatBytes(used)} / ${formatBytes(total)}`;
  }

  return "";
};
</script>

<template>
  <div>
    <div
      v-if="loading"
      class="d-flex align-center justify-center fill-height"
      style="min-height: 400px"
    >
      <v-progress-circular indeterminate color="primary" />
    </div>
    <div v-else-if="device">
      <div class="d-flex flex-wrap align-center mb-6">
        <v-btn
          icon
          variant="text"
          @click="router.push({ name: 'devices.index' })"
          class="mr-3"
          ><v-icon>mdi-arrow-left</v-icon></v-btn
        >
        <div class="flex-grow-1">
          <div class="d-flex align-center gap-2 mb-1">
            <v-chip
              :color="isConnected ? 'success' : 'grey'"
              variant="tonal"
              size="small"
              :prepend-icon="
                isConnected ? 'mdi-broadcast' : 'mdi-broadcast-off'
              "
              >{{ isConnected ? "Live" : "Connecting" }}</v-chip
            >
            <v-chip
              :color="getStatusColor(device.status)"
              variant="flat"
              class="text-uppercase font-weight-bold"
              >{{ device.status }}</v-chip
            >
            <h1 class="text-h4 font-weight-bold ml-2">
              {{ device.name }}
            </h1>
          </div>
          <div class="text-body-2 text-medium-emphasis">
            <v-icon size="14">mdi-ip-network</v-icon>
            {{ device.ip_address }} •
            {{
              device.connection_type === "winrm"
                ? "WinRM"
                : device.connection_type === "local_agent"
                  ? "Local Agent"
                  : `SNMPv${device.snmp_version}`
            }}
            <span v-if="liveLatestMetrics.lastPolledAt" class="ml-2">
              <v-icon size="14">mdi-clock-outline</v-icon>
              Last Polled:
              {{ formatTimeOnly(liveLatestMetrics.lastPolledAt) }}
            </span>
          </div>
        </div>
        <div class="d-flex gap-2">
          <v-btn
            v-if="latestForensicId"
            variant="flat"
            color="error"
            class="pulse-button"
            @click="
              router.push({
                name: 'incidents.forensic',
                params: { id: latestForensicId },
              })
            "
          >
            <v-icon start>mdi-magnify-scan</v-icon>
            Incident Report
          </v-btn>
          <v-btn
            variant="tonal"
            @click="
              router.push({
                name: 'devices.edit',
                params: { id: device.id },
              })
            "
            ><v-icon start>mdi-pencil</v-icon>Edit</v-btn
          >
          <v-btn
            variant="tonal"
            color="info"
            @click="
              router.push({
                name: 'devices.metricsHistory',
                params: { id: device.id },
              })
            "
            ><v-icon start>mdi-chart-line</v-icon>History</v-btn
          >
          <v-btn variant="tonal" color="error" @click="deleteDialog = true"
            ><v-icon start>mdi-delete</v-icon>Delete</v-btn
          >
        </div>
      </div>

      <v-row>
        <v-col cols="12" lg="8">
          <v-tabs v-model="activeTab" class="mb-4" color="primary">
            <v-tab value="overview">Overview</v-tab>
            <v-tab value="network">Network</v-tab>
            <v-tab value="processes">Processes</v-tab>
            <v-tab value="logs">Live Logs</v-tab>
          </v-tabs>

          <v-window v-model="activeTab">
            <v-window-item value="overview">
              <div class="d-flex align-center justify-space-between mb-4">
                <h2 class="text-h6 font-weight-bold">Metrics</h2>
                <v-btn
                  variant="tonal"
                  size="small"
                  @click="pollNow"
                  :loading="isPolling"
                  >Poll Now</v-btn
                >
              </div>
              <v-row>
                <v-col cols="12" md="12">
                  <v-card class="pa-4 border" variant="flat">
                    <div class="text-subtitle-2 mb-1">CPU Load</div>
                    <div class="text-h6 mb-4">
                      {{ formatValue("cpu", liveLatestMetrics.cpu?.value) }}
                    </div>
                    <div style="height: 250px">
                      <Line
                        :data="cpuChartData"
                        :options="deviceChartOptions"
                      />
                    </div>
                  </v-card>
                </v-col>
                <v-col cols="12" md="12">
                  <v-card class="pa-4 border" variant="flat">
                    <div class="text-subtitle-2 mb-1">Memory Usage</div>
                    <div class="text-h6 mb-4">
                      {{
                        formatValue("memory", liveLatestMetrics.memory?.value)
                      }}
                    </div>
                    <div style="height: 250px">
                      <Line
                        :data="memoryChartData"
                        :options="deviceChartOptions"
                      />
                    </div>
                  </v-card>
                </v-col>
              </v-row>

              <v-row
                class="mt-4"
                v-if="Object.keys(liveLatestMetrics.custom).length > 0"
              >
                <v-col cols="12">
                  <v-card class="pa-4 border" variant="flat">
                    <div class="text-subtitle-2 mb-4">Custom Metrics</div>
                    <v-row>
                      <v-col
                        v-for="(
                          customData, identifier
                        ) in liveLatestMetrics.custom"
                        :key="identifier"
                        cols="12"
                        md="4"
                        lg="3"
                      >
                        <v-card variant="outlined" class="pa-3 text-center">
                          <div class="text-caption text-medium-emphasis mb-1">
                            {{ identifier }}
                          </div>
                          <div class="text-h6 font-weight-bold">
                            {{ customData.value }}
                            <span class="text-caption font-weight-medium">{{
                              customData.unit
                            }}</span>
                          </div>
                        </v-card>
                      </v-col>
                    </v-row>
                  </v-card>
                </v-col>
              </v-row>

              <v-row class="mt-4">
                <v-col cols="12">
                  <v-card class="pa-4 border" variant="flat">
                    <div class="text-subtitle-2 mb-4">Disk Partitions</div>
                    <v-row
                      v-if="Object.keys(liveLatestMetrics.disk).length > 0"
                    >
                      <v-col
                        v-for="(diskData, diskName) in liveLatestMetrics.disk"
                        :key="diskName"
                        cols="12"
                        md="6"
                        lg="4"
                      >
                        <div
                          class="d-flex justify-space-between align-center mb-1"
                        >
                          <span
                            class="text-body-2 font-weight-medium text-truncate mr-2"
                            :title="diskName"
                          >
                            <v-icon size="small" class="mr-1"
                              >mdi-harddisk</v-icon
                            >
                            {{ diskName }}
                          </span>
                          <span class="text-body-2 font-weight-bold">{{
                            formatValue("disk", diskData.value)
                          }}</span>
                        </div>
                        <v-progress-linear
                          :model-value="diskData.value"
                          :color="getMetricColor(diskData.value)"
                          height="8"
                          rounded
                        ></v-progress-linear>
                        <div
                          class="text-caption text-medium-emphasis mt-1 text-right"
                          v-if="formatDiskSpace(diskData.metadata)"
                        >
                          {{ formatDiskSpace(diskData.metadata) }}
                        </div>
                      </v-col>
                    </v-row>
                    <div
                      v-else
                      class="text-body-2 text-medium-emphasis text-center pa-4"
                    >
                      No disk data available
                    </div>
                  </v-card>
                </v-col>
              </v-row>

              <v-card class="mt-6">
                <v-card-title class="pa-4 pb-0 text-body-1 font-weight-bold">
                  Recent Incidents
                </v-card-title>
                <v-list v-if="liveIncidents.length > 0">
                  <v-list-item
                    v-for="inc in liveIncidents.slice(0, 5)"
                    :key="inc.id"
                  >
                    <template v-slot:prepend>
                      <v-avatar
                        :color="getSeverityColor(inc.severity)"
                        variant="tonal"
                        size="32"
                      >
                        <v-icon size="16">mdi-alert</v-icon>
                      </v-avatar>
                    </template>
                    <v-list-item-title class="text-body-2">
                      {{ inc.message }}
                    </v-list-item-title>
                    <v-list-item-subtitle class="text-caption">
                      {{ formatRelativeTime(inc.triggered_at) }}
                    </v-list-item-subtitle>
                  </v-list-item>
                </v-list>
                <div v-else class="pa-8 text-center text-medium-emphasis">
                  No active incidents
                </div>
              </v-card>
            </v-window-item>
            <v-window-item value="network"
              ><DeviceNetwork :network-metrics="liveNetworkStats"
            /></v-window-item>
            <v-window-item value="processes"
              ><DeviceProcesses :device="device"
            /></v-window-item>
            <v-window-item value="logs">
              <v-card class="border" variant="flat">
                <v-card-title class="pa-4 text-h6 font-weight-bold"
                  >Live Metrics Stream</v-card-title
                >
                <v-data-table
                  :headers="[
                    { title: 'CPU Utilization', key: 'cpu', sortable: false },
                    { title: 'Memory Usage', key: 'memory', sortable: false },
                    { title: 'Time', key: 'time', sortable: false },
                    { title: 'Disk Usage', key: 'disk', sortable: false },
                  ]"
                  :items="metricsLog"
                  :items-per-page="50"
                  density="compact"
                  class="text-body-2"
                >
                  <template v-slot:item.cpu="{ item }">
                    <span
                      :class="
                        item.cpu > 90 ? 'text-error font-weight-bold' : ''
                      "
                    >
                      {{
                        item.cpu !== null
                          ? parseFloat(item.cpu).toFixed(1) + "%"
                          : "—"
                      }}
                    </span>
                  </template>
                  <template v-slot:item.memory="{ item }">
                    <span
                      :class="
                        item.memory > 90 ? 'text-error font-weight-bold' : ''
                      "
                    >
                      {{
                        item.memory !== null
                          ? parseFloat(item.memory).toFixed(1) + "%"
                          : "—"
                      }}
                    </span>
                  </template>
                  <template v-slot:item.disk="{ item }">
                    <div v-if="Object.keys(item.disk).length > 0">
                      <div
                        v-for="(diskObj, key) in item.disk"
                        :key="key"
                        :class="
                          diskObj.value > 90
                            ? 'text-error font-weight-bold'
                            : ''
                        "
                        class="mb-1"
                      >
                        <span class="font-weight-medium mr-1">{{ key }}:</span>
                        <span>{{ parseFloat(diskObj.value).toFixed(1) }}%</span>
                        <span
                          v-if="formatDiskSpace(diskObj.metadata)"
                          class="text-caption text-medium-emphasis ml-1"
                        >
                          ({{ formatDiskSpace(diskObj.metadata) }})
                        </span>
                      </div>
                    </div>
                    <span v-else>—</span>
                  </template>
                  <template #bottom></template>
                </v-data-table>
              </v-card>
            </v-window-item>
          </v-window>
        </v-col>

        <v-col cols="12" lg="4">
          <v-card class="mb-6">
            <v-card-title class="pa-4 text-body-1 font-weight-bold"
              >System Information</v-card-title
            >
            <v-list density="compact">
              <v-list-item
                title="System Name"
                :subtitle="device.sys_name || '—'"
              />
              <v-list-item
                title="Location"
                :subtitle="device.sys_location || '—'"
              />
              <v-list-item
                title="Uptime"
                :subtitle="
                  formatValue('uptime', liveLatestMetrics.uptime?.value)
                "
              />
              <v-list-item
                title="Description"
                lines="3"
                :subtitle="device.sys_descr || '—'"
              />
              <v-divider class="my-2" />
              <v-list-item title="Hardware Specs">
                <template v-slot:subtitle>
                  <div v-if="device.spec" class="d-flex flex-column gap-1 mt-1">
                    <div class="d-flex align-center">
                      <v-icon size="14" class="mr-1">mdi-cpu-64-bit</v-icon>
                      <span
                        >{{
                          device.spec.cpu_cores || device.spec.cpuCores || "—"
                        }}
                        CPU Cores</span
                      >
                    </div>
                    <div class="d-flex align-center">
                      <v-icon size="14" class="mr-1">mdi-memory</v-icon>
                      <span
                        >{{
                          device.spec.ram_total_gb ||
                          device.spec.ramTotalGb ||
                          "—"
                        }}
                        GB RAM</span
                      >
                    </div>
                    <div class="d-flex align-center">
                      <v-icon size="14" class="mr-1">mdi-harddisk</v-icon>
                      <span
                        >{{
                          device.spec.storage_total_gb ||
                          device.spec.storageTotalGb ||
                          "—"
                        }}
                        GB Total Storage</span
                      >
                    </div>
                    <div
                      class="d-flex align-center"
                      v-if="device.spec.os_name || device.spec.osName"
                    >
                      <v-icon size="14" class="mr-1">{{
                        (device.spec.os_name || device.spec.osName || "")
                          .toLowerCase()
                          .includes("windows")
                          ? "mdi-microsoft-windows"
                          : "mdi-linux"
                      }}</v-icon>
                      <span
                        >{{ device.spec.os_name || device.spec.osName }}
                        {{
                          device.spec.os_version || device.spec.osVersion
                        }}</span
                      >
                    </div>
                  </div>
                  <div v-else class="text-caption italic mt-1">
                    No hardware specs collected yet
                  </div>
                </template>
              </v-list-item>
              <v-divider class="my-2" />
              <v-list-item
                title="Poll Interval"
                :subtitle="`${device.polling_interval || device.pollingInterval || 60} seconds`"
              />
            </v-list>
          </v-card>

          <v-card>
            <v-card-title class="pa-4 text-body-1 font-weight-bold"
              >Protocol Settings</v-card-title
            >
            <v-list density="compact">
              <v-list-item
                title="Protocol"
                :subtitle="
                  device.connection_type === 'winrm'
                    ? 'WinRM'
                    : device.connection_type === 'local_agent'
                      ? 'Local Agent'
                      : 'SNMP'
                "
              />
              <v-list-item
                v-if="device.connection_type === 'snmp'"
                title="SNMP Version"
                :subtitle="`v${device.snmp_version}`"
              />
              <v-list-item
                v-if="device.connection_type === 'snmp'"
                title="Community"
                subtitle="••••••••"
              />
            </v-list>
          </v-card>
        </v-col>
      </v-row>
    </div>

    <v-dialog v-model="deleteDialog" max-width="400">
      <v-card>
        <v-card-title class="text-h6">Delete Device?</v-card-title>
        <v-card-text>
          Are you sure you want to delete **{{ device?.name }}**? This action
          cannot be undone and all historical data will be lost.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleteDialog = false">Cancel</v-btn>
          <v-btn color="error" @click="deleteDevice">Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.pulse-button {
  animation: pulse-red 2s infinite;
}

@keyframes pulse-red {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(255, 82, 82, 0.7);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 10px rgba(255, 82, 82, 0);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(255, 82, 82, 0);
  }
}
</style>

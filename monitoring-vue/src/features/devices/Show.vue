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
const { getStatusColor, getSeverityColor, getMetricColor } = useDeviceStatus();
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();
const { on, emit, join, isConnected: checkConnection } = useSocket();

const device = ref(null);
const loading = ref(true);
const isConnected = ref(false);
const isPolling = ref(false);
const updatingAgent = ref(false);
const updateConfirmDialog = ref(false);

const currentTime = ref(moment());
let timer = null;

const deleteDialog = ref(false);

const liveLatestMetrics = reactive({
  cpu: null,
  memory: null,
  disk: {},
  custom: {},
  uptime: null,
  last_polled_at: null,
});
const latest_forensic_id = ref(null);
const liveIncidents = ref([]);
const liveNetworkStats = reactive({});
const history = reactive({ cpu: [], memory: [], disk: {} });
const predictionHistory = ref([]);

const monitoringStore = useMonitoringStore();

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
  loading.value = true;
  device.value = null;
  try {
    const id = route.params.id;
    const [devRes, metricsRes, incidentsRes, predHistRes] = await Promise.all([
      deviceService.getById(id),
      axios.get(`/devices/${id}/metrics?minutes=60`),
      axios.get(`/incidents?device=${id}&status=open`),
      deviceService.getPredictionHistory(id),
    ]);

    device.value = devRes.device;
    liveIncidents.value = devRes.incidents || incidentsRes.data;
    predictionHistory.value = predHistRes;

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
          liveLatestMetrics.last_polled_at = latestTs;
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
    latest_forensic_id.value = devRes.latest_forensic_id;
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

watch(
  () => route.params.id,
  (newId) => {
    if (newId) {
      fetchData();
    }
  },
  { immediate: true },
);

onMounted(() => {
  timer = setInterval(() => {
    currentTime.value = moment();
  }, 1000);

  on("connect", () => {
    isConnected.value = true;
  });
  on("disconnect", () => {
    isConnected.value = false;
  });

  const deviceId = route.params.id;
  join(`device.${deviceId}`);

  on(`device.${deviceId}.updated`, (event) => {
    const metricsArray = event.raw_metrics || event.metrics || [];
    if (Array.isArray(metricsArray)) {
      // Logic for processing metrics remains but metricsLog removal handled here
    }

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

      liveLatestMetrics.last_polled_at = ts;

      const hasDisk = metricsArray2.some((m) => m.metric_type === "disk");
      const hasCustom = metricsArray2.some((m) => m.metric_type === "custom");
      const hasNetwork = metricsArray2.some((m) =>
        m.metric_type?.startsWith("network"),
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

        if (m.metric_type === "cpu") {
          liveLatestMetrics.cpu = m;
          history.cpu.push([ts, m.value]);
          while (history.cpu.length > 0 && history.cpu[0][0] < oneHourAgo)
            history.cpu.shift();
        } else if (m.metric_type === "memory") {
          liveLatestMetrics.memory = m;
          history.memory.push([ts, m.value]);
          while (history.memory.length > 0 && history.memory[0][0] < oneHourAgo)
            history.memory.shift();
        } else if (m.metric_type === "disk" && m.identifier) {
          newDiskMetrics[m.identifier] = m;
        } else if (m.metric_type === "custom" && m.identifier) {
          newCustomMetrics[m.identifier] = m;
        } else if (m.metric_type && m.metric_type.startsWith("network")) {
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

const updateAgent = async () => {
  updateConfirmDialog.value = false;
  updatingAgent.value = true;
  try {
    const res = await axios.post(`/devices/${device.value.id}/agent-update`);
    monitoringStore.showSnackbar(
      res.message || "Agent update triggered successfully",
      "success",
    );
  } catch (err) {
    console.error("Update failed:", err);
    monitoringStore.showSnackbar(
      err.message || "Failed to update agent",
      "error",
    );
  } finally {
    updatingAgent.value = false;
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

// Provide data to child components (tabs)
provide("deviceContext", {
  device,
  liveLatestMetrics,
  cpuChartData,
  memoryChartData,
  deviceChartOptions,
  liveIncidents,
  isPolling,
  liveNetworkStats,
  predictionHistory,
  pollNow: () => pollNow(),
});
</script>

<template>
  <div>
    <div v-if="loading" class="pa-6">
      <v-row>
        <v-col cols="12">
          <v-skeleton-loader type="list-item-avatar-three-line" class="bg-transparent mb-6"></v-skeleton-loader>
          <v-skeleton-loader type="heading" class="bg-transparent mb-6"></v-skeleton-loader>
        </v-col>
        <v-col cols="12" lg="8">
          <v-skeleton-loader type="card" class="bg-transparent mb-6"></v-skeleton-loader>
          <v-skeleton-loader type="card" class="bg-transparent"></v-skeleton-loader>
        </v-col>
        <v-col cols="12" lg="4">
          <v-skeleton-loader type="card" class="bg-transparent mb-6" height="300"></v-skeleton-loader>
          <v-skeleton-loader type="card" class="bg-transparent" height="200"></v-skeleton-loader>
        </v-col>
      </v-row>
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
            <span v-if="liveLatestMetrics.last_polled_at" class="ml-2">
              <v-icon size="14">mdi-clock-outline</v-icon>
              Last Polled:
              {{ formatTimeOnly(liveLatestMetrics.last_polled_at) }}</span
            >
          </div>
        </div>
        <div class="d-flex flex-wrap align-center justify-end ga-2">
          <v-btn
            v-if="latest_forensic_id"
            variant="flat"
            color="error"
            class="pulse-button"
            @click="
              router.push({
                name: 'incidents.forensic',
                params: { id: latest_forensic_id },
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
            v-if="device.connection_type === 'local_agent'"
            variant="flat"
            color="warning"
            :loading="updatingAgent"
            @click="updateConfirmDialog = true"
          >
            <v-icon start>mdi-update</v-icon>Update Agent
          </v-btn>
          <v-btn variant="tonal" color="error" @click="deleteDialog = true"
            ><v-icon start>mdi-delete</v-icon>Delete</v-btn
          >
        </div>
      </div>

      <v-row>
        <v-col cols="12" lg="8">
          <v-tabs class="mb-4" color="primary">
            <v-tab
              :to="{
                name: 'devices.show.overview',
                params: { id: route.params.id },
              }"
              exact
            >
              <v-icon start>mdi-view-dashboard-outline</v-icon>
              Overview
            </v-tab>
            <v-tab
              :to="{
                name: 'devices.show.network',
                params: { id: route.params.id },
              }"
              exact
            >
              <v-icon start>mdi-lan</v-icon>
              Network
            </v-tab>
            <v-tab
              :to="{
                name: 'devices.show.processes',
                params: { id: route.params.id },
              }"
              exact
            >
              <v-icon start>mdi-application-cog-outline</v-icon>
              Processes
            </v-tab>
            <v-tab
              :to="{
                name: 'devices.show.ai-history',
                params: { id: route.params.id },
              }"
              exact
            >
              <v-icon start>mdi-robot</v-icon>
              AI History
            </v-tab>
            <v-tab
              :to="{
                name: 'devices.show.history',
                params: { id: route.params.id },
              }"
              exact
            >
              <v-icon start>mdi-chart-timeline-variant</v-icon>
              History
            </v-tab>
          </v-tabs>

          <v-row v-if="device">
            <v-col cols="12">
              <router-view />
            </v-col>
          </v-row>
        </v-col>

        <v-col cols="12" lg="4">
          <v-card class="mb-6">
            <v-card-title class="pa-4 text-body-1 font-weight-bold"
              >System Information</v-card-title
            >
            <v-list density="compact">
              <v-list-item
                title="IP Address"
                :subtitle="device.ip_address || '—'"
              />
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
                  formatValue(
                    'uptime',
                    null,
                    liveLatestMetrics.uptime,
                    currentTime,
                  )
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
                      <span>{{ device.spec.cpu_cores || "—" }} CPU Cores</span>
                    </div>
                    <div class="d-flex align-center">
                      <v-icon size="14" class="mr-1">mdi-memory</v-icon>
                      <span>{{ device.spec.ram_total_gb || "—" }} GB RAM</span>
                    </div>
                    <div class="d-flex align-center">
                      <v-icon size="14" class="mr-1">mdi-harddisk</v-icon>
                      <span
                        >{{ device.spec.storage_total_gb || "—" }} GB Total
                        Storage</span
                      >
                    </div>
                    <div class="d-flex align-center" v-if="device.spec.os_name">
                      <v-icon size="14" class="mr-1">{{
                        device.spec.os_name.toLowerCase().includes("windows")
                          ? "mdi-microsoft-windows"
                          : "mdi-linux"
                      }}</v-icon>
                      <span
                        >{{ device.spec.os_name }}
                        {{ device.spec.os_version }}</span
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
                :subtitle="`${device.polling_interval || 60} seconds`"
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

    <ConfirmDialog
      v-model="updateConfirmDialog"
      title="Update Agent?"
      message="Are you sure you want to update the agent? The service will restart and may be temporarily unavailable."
      confirm-text="Update Now"
      confirm-color="warning"
      @confirm="updateAgent"
    />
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

<script setup>
import { computed, ref, reactive, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppLayout from "../../layouts/AppLayout.vue";
import DeviceProcesses from "./partials/DeviceProcesses.vue";
import DeviceNetwork from "./partials/DeviceNetwork.vue";
import { useDeviceStatus } from "../../composables/useDeviceStatus";
import axios from "../../utils/axios";
import socket from "../../utils/socket";
import moment from "moment";

const route = useRoute();
const router = useRouter();
const { getStatusColor, getStatusIcon, getSeverityColor, getMetricColor } =
  useDeviceStatus();

const device = ref(null);
const loading = ref(true);
const activeTab = ref("overview");
const isConnected = ref(false);
const isPolling = ref(false);

const liveLatestMetrics = reactive({
  cpu: null,
  memory: null,
  disk: {},
  uptime: null,
});
const liveIncidents = ref([]);
const liveNetworkStats = reactive({});
const history = reactive({ cpu: [], memory: [], disk: {} });

const commonChartOptions = computed(() => ({
  time: { useUTC: false },
  chart: {
    backgroundColor: "transparent",
    style: { fontFamily: "Inter, sans-serif" },
    height: 250,
  },
  title: { text: null },
  credits: { enabled: false },
  xAxis: {
    type: "datetime",
    tickInterval: 2 * 60 * 1000,
    labels: {
      style: { color: "#9ca3af" },
      format: "{value:%H:%M}",
    },
    gridLineWidth: 1,
    gridLineColor: "rgba(156, 163, 175, 0.1)",
  },
  yAxis: {
    title: { text: null },
    labels: { style: { color: "#9ca3af" }, format: "{value}%" },
    min: 0,
    max: 100,
    tickAmount: 5,
  },
  tooltip: {
    shared: true,
    valueSuffix: "%",
    valueDecimals: 1,
    borderRadius: 8,
  },
  legend: { enabled: false },
  plotOptions: {
    area: { fillOpacity: 0.2, marker: { enabled: false }, lineWidth: 2 },
  },
}));

const cpuChartOptions = computed(() => ({
  ...commonChartOptions.value,
  series: [
    {
      type: "area",
      name: "CPU Load",
      data: history.cpu.map((p) => [...p]),
      color: "#06b6d4",
    },
  ],
}));

const memoryChartOptions = computed(() => ({
  ...commonChartOptions.value,
  series: [
    {
      type: "area",
      name: "Memory Usage",
      data: history.memory.map((p) => [...p]),
      color: "#8b5cf6",
    },
  ],
}));

const fetchData = async () => {
  try {
    const id = route.params.id;
    const [devRes, metricsRes, incidentsRes] = await Promise.all([
      axios.get(`/devices/${id}`),
      axios.get(`/devices/${id}/metrics?minutes=10`),
      axios.get(`/incidents?device=${id}&status=open`),
    ]);

    device.value = devRes.data.device;
    liveIncidents.value = devRes.data.incidents || incidentsRes.data;

    // Process initial metrics for charts
    if (metricsRes.data) {
      history.cpu =
        metricsRes.data.cpu?.map((m) => [
          moment(m.timestamp).valueOf(),
          m.value,
        ]) || [];
      history.memory =
        metricsRes.data.memory?.map((m) => [
          moment(m.timestamp).valueOf(),
          m.value,
        ]) || [];
      // Set latest metrics
      if (metricsRes.data.latest) {
        liveLatestMetrics.cpu = metricsRes.data.latest.cpu;
        liveLatestMetrics.memory = metricsRes.data.latest.memory;
        liveLatestMetrics.uptime = metricsRes.data.latest.uptime;

        // Disk metrics require special mapped keys since they come as an object of partitions
        if (metricsRes.data.latest.disk) {
          Object.assign(liveLatestMetrics.disk, metricsRes.data.latest.disk);
        }
      }
    }
  } catch (err) {
    console.error("Failed to fetch device details:", err);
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

  const deviceId = route.params.id;
  socket.emit("join", `device.${deviceId}`);

  socket.on("metrics.updated", (event) => {
    if (String(event.device_id) !== String(deviceId)) return;

    console.log("Metrics updated:", event);
    isConnected.value = true;
    if (event.status) device.value.status = event.status;

    if (event.metrics) {
      const ts = Date.now();

      // Create a temporary object to hold new disk states to preserve reactivity
      const newDiskMetrics = { ...liveLatestMetrics.disk };

      const tenMinsAgo = ts - 10 * 60 * 1000;

      event.metrics.forEach((m) => {
        if (m.metricType === "cpu") {
          liveLatestMetrics.cpu = m;
          history.cpu.push([ts, m.value]);
          while (history.cpu.length > 0 && history.cpu[0][0] < tenMinsAgo)
            history.cpu.shift();
        } else if (m.metricType === "memory") {
          liveLatestMetrics.memory = m;
          history.memory.push([ts, m.value]);
          while (history.memory.length > 0 && history.memory[0][0] < tenMinsAgo)
            history.memory.shift();
        } else if (m.metricType === "disk" && m.identifier) {
          newDiskMetrics[m.identifier] = m;
        } else if (m.metricType && m.metricType.startsWith("network")) {
          const iface = m.identifier || "eth0";
          if (!liveNetworkStats[iface]) liveNetworkStats[iface] = {};
          if (m.metricType === "network_in") liveNetworkStats[iface].in = m;
          else liveNetworkStats[iface].out = m;
        } else if (m.metricType === "uptime") {
          liveLatestMetrics.uptime = m;
        }
      });

      // Reassign to trigger Vue reactivity
      Object.assign(liveLatestMetrics.disk, newDiskMetrics);
    }
  });
});

onUnmounted(() => {
  socket.off("metrics.updated");
});

const pollNow = async () => {
  isPolling.value = true;
  try {
    await axios.post(`/devices/${device.value.id}/poll`);
    // Results will come via socket
  } catch (err) {
    console.error("Poll failed:", err);
  } finally {
    isPolling.value = false;
  }
};

const formatValue = (type, value) => {
  if (value === null || value === undefined) return "—";
  if (type === "uptime") {
    const days = Math.floor(value / 86400);
    const hours = Math.floor((value % 86400) / 3600);
    return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
  }
  return `${parseFloat(value).toFixed(1)}%`;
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
            {{ device.ip_address }} • SNMPv{{ device.snmp_version }}
          </div>
        </div>
        <div class="d-flex gap-2">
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
          <v-btn variant="tonal" color="error"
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
                    <highcharts :options="cpuChartOptions" />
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
                    <highcharts :options="memoryChartOptions" />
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
                          v-if="diskData.metadata?.total_kb"
                        >
                          {{
                            Math.round(
                              (diskData.metadata.used_kb || 0) / 1024 / 1024,
                            )
                          }}
                          /
                          {{
                            Math.round(
                              (diskData.metadata.total_kb || 0) / 1024 / 1024,
                            )
                          }}
                          GB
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
                <v-card-title class="pa-4 pb-0 text-body-1 font-weight-bold"
                  >Recent Incidents</v-card-title
                >
                <v-list v-if="liveIncidents.length > 0">
                  <v-list-item
                    v-for="inc in liveIncidents.slice(0, 5)"
                    :key="inc.id"
                  >
                    <template v-slot:prepend
                      ><v-avatar
                        :color="getSeverityColor(inc.severity)"
                        variant="tonal"
                        size="32"
                        ><v-icon size="16">mdi-alert</v-icon></v-avatar
                      ></template
                    >
                    <v-list-item-title class="text-body-2">{{
                      inc.message
                    }}</v-list-item-title>
                    <v-list-item-subtitle class="text-caption">{{
                      moment(inc.triggered_at).fromNow()
                    }}</v-list-item-subtitle>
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
                :subtitle="device.sys_descr || '—'"
              />
            </v-list>
          </v-card>
        </v-col>
      </v-row>
    </div>
  </div>
</template>

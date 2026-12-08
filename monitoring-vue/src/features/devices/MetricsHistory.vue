<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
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
import PageHeader from "@common/PageHeader.vue";
import { deviceService } from "@api";
import { useChartOptions } from "@composables/useChartOptions";
import { formatDateTime, formatUptime } from "@utils/format";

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
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();

const deviceId = route.params.id as string;
const device = ref<any>(null);
const loading = ref(true);

// Pagination & Table State
const tableOptions = ref({ page: 1, itemsPerPage: 15 });
const totalItems = ref(0);
const tableLoading = ref(false);
const historyResponse = ref<any>({ data: [], meta: {} });

// Chart State
const chartDataResponse = ref<any>({});
const timeframe = ref(60); // minutes
const selectedMetricType = ref("all");

const timeframeOptions = [
  { title: "Last 1 Hour", value: 60 },
  { title: "Last 2 Hours", value: 120 },
  { title: "Last 3 Hours", value: 180 },
  { title: "Last 6 Hours", value: 360 },
  { title: "Last 24 Hours", value: 1440 },
  { title: "Last 7 Days", value: 10080 },
  { title: "Last 30 Days", value: 43200 },
];

const metricTypeOptions = [
  { title: "All Metrics", value: "all" },
  { title: "CPU", value: "cpu" },
  { title: "Memory", value: "memory" },
  { title: "Disk", value: "disk" },
  { title: "Network In", value: "network_in" },
  { title: "Network Out", value: "network_out" },
  { title: "Uptime", value: "uptime" },
  { title: "Custom", value: "custom" },
];

const showChart = (type: string) =>
  selectedMetricType.value === "all" || selectedMetricType.value === type;

/** Summary: count data points per metric type from chart data */
const metricTypeCounts = computed(() => {
  const data = chartDataResponse.value;
  if (!data || typeof data !== "object") return [];

  const iconMap: Record<string, string> = {
    cpu: "mdi-chip",
    memory: "mdi-memory",
    disk: "mdi-harddisk",
    network_in: "mdi-download-network",
    network_out: "mdi-upload-network",
    uptime: "mdi-clock-check-outline",
    custom: "mdi-tune-variant",
  };
  const labelMap: Record<string, string> = {
    cpu: "CPU",
    memory: "Memory",
    disk: "Disk",
    network_in: "Net In",
    network_out: "Net Out",
    uptime: "Uptime",
    custom: "Custom",
  };

  return Object.keys(data)
    .filter((k) => Array.isArray(data[k]) && k !== "offline")
    .map((k) => ({
      type: k,
      label: labelMap[k] || k,
      icon: iconMap[k] || "mdi-chart-line",
      count: data[k].length,
    }))
    .sort((a, b) => b.count - a.count);
});

/** Date range string based on selected timeframe */
const dateRange = computed(() => {
  const now = moment();
  const from = moment().subtract(timeframe.value, "minutes");
  return {
    from: formatDateTime(from),
    to: formatDateTime(now),
  };
});

const totalDataPoints = computed(() =>
  metricTypeCounts.value.reduce((sum, m) => sum + m.count, 0),
);

const chartOptions = computed(() => ({
  ...baseLineOptions.value,
  scales: {
    ...baseLineOptions.value.scales,
    x: {
      ...baseLineOptions.value.scales.x,
      type: "time" as const,
      time: {
        unit: (timeframe.value <= 60
          ? "minute"
          : timeframe.value <= 1440
            ? "hour"
            : "day") as "minute" | "hour" | "day",
      },
    },
  },
}));

/**
 * Groups raw metrics by timestamp and averages values to ensure a single smooth line
 * even if multiple sensors/cores exist for the same timestamp.
 */
const getProcessedChartData = (type: string) => {
  const raw = chartDataResponse.value[type] || [];
  const grouped = new Map<number, { sum: number; count: number }>();

  raw.forEach((m: any) => {
    const ts = m.collected_at;
    const existing = grouped.get(ts) || { sum: 0, count: 0 };
    grouped.set(ts, {
      sum: existing.sum + Number(m.value),
      count: existing.count + 1,
    });
  });

  return Array.from(grouped.entries())
    .map(([ts, data]) => ({ x: ts, y: data.sum / data.count }))
    .sort((a, b) => a.x - b.x);
};

const cpuChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "CPU Load",
      getProcessedChartData("cpu"),
      metricColors.cpu.light,
      metricColors.cpu.dark,
    ),
  ],
}));

const memoryChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Memory Usage",
      getProcessedChartData("memory"),
      metricColors.memory.light,
      metricColors.memory.dark,
    ),
  ],
}));

const fetchChartData = async () => {
  loading.value = true;
  try {
    const hours = Math.ceil(timeframe.value / 60);
    const metricType =
      selectedMetricType.value !== "all" ? selectedMetricType.value : undefined;

    const [devRes, chartRes] = await Promise.all([
      deviceService.getById(deviceId),
      deviceService.getMetrics(deviceId, {
        hours,
        metric_type: metricType,
      }),
    ]);

    device.value = devRes.device;
    chartDataResponse.value = chartRes;
  } catch (err: any) {
    if (err.response?.status === 404) {
      router.push({ name: "devices.index" });
      return;
    }
  } finally {
    loading.value = false;
  }
};

const fetchTableData = async () => {
  tableLoading.value = true;
  try {
    const hours = Math.ceil(timeframe.value / 60);
    const metricType =
      selectedMetricType.value !== "all" ? selectedMetricType.value : undefined;

    const tableRes = await deviceService.getMetricsHistory(deviceId, {
      hours,
      limit: tableOptions.value.itemsPerPage,
      page: tableOptions.value.page,
      metric_type: metricType,
    });

    historyResponse.value = tableRes;
    totalItems.value = tableRes.meta?.total || tableRes.data?.length || 0;
  } catch (err: any) {
    if (err.response?.status === 404) {
      router.push({ name: "devices.index" });
      return;
    }
  } finally {
    tableLoading.value = false;
  }
};

const handleFilterChange = () => {
  // Reset table to first page on filter change
  tableOptions.value.page = 1;
  fetchChartData();
  fetchTableData();
};

const refresh = () => {
  fetchChartData();
  fetchTableData();
};

const formatValue = (value: any, unit: string | null) => {
  if (value === null || value === undefined) return "—";
  const numValue = parseFloat(value);

  if (unit === "bytes") {
    if (numValue === 0) return "0 bytes";
    const k = 1024;
    const sizes = ["bytes", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(numValue) / Math.log(k));
    return parseFloat((numValue / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }

  if (unit === "s" || unit === "seconds") {
    return formatUptime(numValue);
  }

  if (unit === "%") {
    return numValue.toFixed(2) + " %";
  }

  return numValue.toFixed(2) + (unit ? " " + unit : "");
};

onMounted(() => {
  fetchChartData();
  // table data will be fetched automatically by v-data-table-server on mount
});
// Rows come back newest-first from the server, one page at a time, so column sorting is off.
const tableHeaders = [
  { title: "Timestamp", key: "collected_at", sortable: false },
  { title: "Metric", key: "metric_type", sortable: false },
  { title: "Value", key: "value", sortable: false },
  { title: "Identifier", key: "identifier", sortable: false },
];
const itemsPerPageOptions = [15, 50, 100, 500];
</script>

<template>
  <div class="metrics-history">
    <PageHeader
      v-if="device"
      :title="`${device.name} - Metrics History`"
      :subtitle="`Detailed historical data for ${device.ip_address}`"
    >
      <template #actions>
        <v-btn
          variant="outlined"
          prepend-icon="mdi-arrow-left"
          @click="
            router.push({ name: 'devices.show', params: { id: deviceId } })
          "
          class="mr-2"
        >
          Back to Device
        </v-btn>
        <v-btn
          color="primary"
          prepend-icon="mdi-refresh"
          @click="refresh"
          :loading="loading"
        >
          Refresh
        </v-btn>
      </template>
    </PageHeader>

    <div v-if="loading && !device" class="d-flex justify-center pa-12">
      <v-progress-circular indeterminate color="primary" size="64" />
    </div>

    <div v-else-if="device">
      <v-row class="mb-6">
        <v-col cols="12">
          <v-card class="pa-4 border" variant="flat">
            <div class="d-flex align-center justify-space-between mb-4">
              <div class="text-h6 font-weight-bold">History Configuration</div>
              <div class="d-flex align-center ga-3">
                <div style="width: 220px">
                  <v-select
                    v-model="selectedMetricType"
                    :items="metricTypeOptions"
                    label="Metric Type"
                    hide-details
                    density="compact"
                    variant="outlined"
                    @update:model-value="handleFilterChange"
                  />
                </div>
                <div style="width: 220px">
                  <v-select
                    v-model="timeframe"
                    :items="timeframeOptions"
                    label="Time Range"
                    hide-details
                    density="compact"
                    variant="outlined"
                    @update:model-value="handleFilterChange"
                  />
                </div>
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <!-- Collection Summary -->
      <v-row class="mb-6">
        <v-col cols="12">
          <v-card class="pa-4 border" variant="flat">
            <div class="d-flex align-center justify-space-between mb-3">
              <div class="text-h6 font-weight-bold">Collection Summary</div>
              <div class="text-body-2 text-medium-emphasis">
                <v-icon size="16" class="mr-1">mdi-calendar-range</v-icon>
                {{ dateRange.from }} &mdash; {{ dateRange.to }}
              </div>
            </div>
            <v-divider class="mb-4" />
            <div class="d-flex flex-wrap ga-3">
              <v-chip
                v-for="m in metricTypeCounts"
                :key="m.type"
                :prepend-icon="m.icon"
                variant="tonal"
                label
                size="default"
                class="font-weight-medium"
              >
                {{ m.label }}
                <template #append>
                  <span class="ml-2 font-weight-bold">{{
                    m.count.toLocaleString()
                  }}</span>
                </template>
              </v-chip>
              <v-chip
                v-if="metricTypeCounts.length > 1"
                prepend-icon="mdi-sigma"
                color="primary"
                variant="tonal"
                label
                size="default"
                class="font-weight-medium"
              >
                Total
                <template #append>
                  <span class="ml-2 font-weight-bold">{{
                    totalDataPoints.toLocaleString()
                  }}</span>
                </template>
              </v-chip>
            </div>
          </v-card>
        </v-col>
      </v-row>
      <v-row v-if="showChart('cpu') || showChart('memory')">
        <v-col
          v-if="showChart('cpu')"
          cols="12"
          :md="showChart('memory') ? 6 : 12"
        >
          <v-card class="pa-4 border" variant="flat">
            <div class="text-subtitle-1 font-weight-bold mb-4">
              CPU Utilization (%)
            </div>
            <div style="height: 300px">
              <Line :data="cpuChartData" :options="chartOptions" />
            </div>
          </v-card>
        </v-col>
        <v-col
          v-if="showChart('memory')"
          cols="12"
          :md="showChart('cpu') ? 6 : 12"
        >
          <v-card class="pa-4 border" variant="flat">
            <div class="text-subtitle-1 font-weight-bold mb-4">
              Memory Utilization (%)
            </div>
            <div style="height: 300px">
              <Line :data="memoryChartData" :options="chartOptions" />
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row class="mt-6">
        <v-col cols="12">
          <v-card class="border" variant="flat">
            <v-card-title class="pa-4 font-weight-bold"
              >Historical Data Log</v-card-title
            >
            <v-divider />
            <v-data-table-server
              :headers="tableHeaders"
              :items="historyResponse.data"
              :items-length="totalItems"
              v-model:page="tableOptions.page"
              v-model:items-per-page="tableOptions.itemsPerPage"
              :items-per-page-options="itemsPerPageOptions"
              :loading="tableLoading"
              @update:options="fetchTableData"
              hover
              density="comfortable"
            >
              <template v-slot:item.collected_at="{ item }">
                {{ formatDateTime(item.collected_at) }}
              </template>
              <template v-slot:item.metric_type="{ item }">
                <v-chip size="x-small" label class="text-uppercase">{{
                  item.metric_type
                }}</v-chip>
              </template>
              <template v-slot:item.value="{ value, item }">
                <span class="font-weight-bold">
                  {{ formatValue(value, item?.unit) }}
                </span>
              </template>
            </v-data-table-server>
          </v-card>
        </v-col>
      </v-row>
    </div>
  </div>
</template>

<style scoped>
.metrics-history {
  padding-bottom: 2rem;
}
</style>

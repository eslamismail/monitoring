<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import moment from "moment";
import { useRoute } from "vue-router";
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
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();

const deviceId = route.params.id as string;
const device = ref<any>(null);
const loading = ref(true);

const tableOptions = ref({ page: 1, itemsPerPage: 15 });
const totalItems = ref(0);
const tableLoading = ref(false);
const historyResponse = ref<any>({ data: [], meta: {} });

const chartDataResponse = ref<any>({});
const timeframe = ref(60);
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
  { title: "RAM", value: "memory" },
  { title: "Active Connections", value: "active_users" },
  { title: "Disk", value: "disk" },
  { title: "Network In", value: "network_in" },
  { title: "Network Out", value: "network_out" },
  { title: "Uptime", value: "uptime" },
  { title: "Custom", value: "custom" },
];

const iconMap: Record<string, string> = {
  cpu: "mdi-cpu-64-bit",
  memory: "mdi-memory",
  active_users: "mdi-account-multiple",
  disk: "mdi-harddisk",
  network_in: "mdi-download-network",
  network_out: "mdi-upload-network",
  uptime: "mdi-clock-check-outline",
  custom: "mdi-tune-variant",
};
const labelMap: Record<string, string> = {
  cpu: "CPU",
  memory: "RAM",
  active_users: "Active Connections",
  disk: "Disk",
  network_in: "Net In",
  network_out: "Net Out",
  uptime: "Uptime",
  custom: "Custom",
};

const showChart = (type: string) =>
  selectedMetricType.value === "all" || selectedMetricType.value === type;

const metricTypeCounts = computed(() => {
  const data = chartDataResponse.value;
  if (!data || typeof data !== "object") return [];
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

const dateRange = computed(() => ({
  from: formatDateTime(moment().subtract(timeframe.value, "minutes")),
  to: formatDateTime(moment()),
}));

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
      "RAM Usage",
      getProcessedChartData("memory"),
      metricColors.memory.light,
      metricColors.memory.dark,
    ),
  ],
}));

const activeUsersChartData = computed(() => ({
  datasets: [
    createLineDataset(
      "Active Connections",
      getProcessedChartData("active_users"),
      metricColors.active_users.light,
      metricColors.active_users.dark,
    ),
  ],
}));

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
  if (unit === "s" || unit === "seconds") return formatUptime(numValue);
  if (unit === "%") return numValue.toFixed(2) + " %";
  return numValue.toFixed(2) + (unit ? " " + unit : "");
};

const fetchChartData = async () => {
  loading.value = true;
  try {
    const hours = Math.ceil(timeframe.value / 60);
    const metricType =
      selectedMetricType.value !== "all" ? selectedMetricType.value : undefined;
    const [devRes, chartRes] = await Promise.all([
      deviceService.getById(deviceId),
      deviceService.getMetrics(deviceId, { hours, metric_type: metricType }),
    ]);
    device.value = devRes.device;
    chartDataResponse.value = chartRes;
  } catch (err: any) {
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
    totalItems.value = tableRes.meta?.total ?? tableRes.data?.length ?? 0;
  } catch (err: any) {
  } finally {
    tableLoading.value = false;
  }
};

const handleFilterChange = () => {
  tableOptions.value.page = 1;
  fetchChartData();
  fetchTableData();
};

const refresh = () => {
  fetchChartData();
  fetchTableData();
};

// The table loads itself through v-data-table-server's @update:options on mount.
onMounted(() => fetchChartData());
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
  <div>
    <div v-if="loading && !device" class="hist-loading">
      <v-progress-circular indeterminate color="primary" size="40" />
    </div>

    <div v-else-if="device">
      <!-- ─── Toolbar ───────────────────────────────────────── -->
      <div class="hist-toolbar">
        <div class="hist-toolbar__selects">
          <v-select
            v-model="selectedMetricType"
            :items="metricTypeOptions"
            label="Metric"
            hide-details
            density="compact"
            variant="outlined"
            rounded="lg"
            class="hist-select"
            @update:model-value="handleFilterChange"
          />
          <v-select
            v-model="timeframe"
            :items="timeframeOptions"
            label="Range"
            hide-details
            density="compact"
            variant="outlined"
            rounded="lg"
            class="hist-select"
            @update:model-value="handleFilterChange"
          />
        </div>
        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="loading"
          @click="refresh"
        >
          <v-icon start size="13">mdi-refresh</v-icon>Refresh
        </v-btn>
      </div>

      <!-- ─── Summary chips ────────────────────────────────── -->
      <div class="hist-summary">
        <div class="hist-summary__range">
          <v-icon size="13" class="mr-1">mdi-calendar-range</v-icon>
          {{ dateRange.from }} — {{ dateRange.to }}
        </div>
        <div class="hist-summary__chips">
          <span
            v-for="m in metricTypeCounts"
            :key="m.type"
            class="hist-chip"
            :class="{ 'hist-chip--active': selectedMetricType === m.type }"
            @click="
              selectedMetricType = m.type;
              handleFilterChange();
            "
          >
            <v-icon size="11" class="mr-1">{{ m.icon }}</v-icon>
            {{ m.label }}
            <span class="hist-chip__count">{{ m.count.toLocaleString() }}</span>
          </span>
          <span
            v-if="metricTypeCounts.length > 1"
            class="hist-chip hist-chip--total"
          >
            <v-icon size="11" class="mr-1">mdi-sigma</v-icon>
            Total
            <span class="hist-chip__count">{{
              totalDataPoints.toLocaleString()
            }}</span>
          </span>
        </div>
      </div>

      <!-- ─── Charts ───────────────────────────────────────── -->
      <div v-if="showChart('cpu')" class="hist-chart-card mb-3">
        <div class="hist-chart-card__header">
          <div class="hist-chart-card__icon hist-chart-card__icon--cpu">
            <v-icon size="13">mdi-cpu-64-bit</v-icon>
          </div>
          CPU Utilization (%)
        </div>
        <div class="hist-chart-card__body">
          <Line :data="cpuChartData" :options="chartOptions" />
        </div>
      </div>

      <div v-if="showChart('memory')" class="hist-chart-card mb-3">
        <div class="hist-chart-card__header">
          <div class="hist-chart-card__icon hist-chart-card__icon--memory">
            <v-icon size="13">mdi-memory</v-icon>
          </div>
          RAM Utilization (%)
        </div>
        <div class="hist-chart-card__body">
          <Line :data="memoryChartData" :options="chartOptions" />
        </div>
      </div>

      <div v-if="showChart('active_users')" class="hist-chart-card mb-3">
        <div class="hist-chart-card__header">
          <div
            class="hist-chart-card__icon"
            style="background: rgba(245, 158, 11, 0.12); color: #f59e0b"
          >
            <v-icon size="13">mdi-account-multiple</v-icon>
          </div>
          Active Connections
        </div>
        <div class="hist-chart-card__body">
          <Line
            :data="activeUsersChartData"
            :options="{
              ...chartOptions,
              scales: {
                ...chartOptions.scales,
                y: {
                  ...chartOptions.scales.y,
                  max: undefined,
                  ticks: {
                    ...chartOptions.scales.y.ticks,
                    callback: (val) => Number(val).toString(),
                  },
                },
              },
            }"
          />
        </div>
      </div>

      <!-- ─── Data log table ───────────────────────────────── -->
      <div class="hist-table-card">
        <div class="hist-table-card__header">
          <v-icon size="14" class="mr-1">mdi-table</v-icon>
          Data Log
        </div>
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
          density="compact"
          class="hist-table"
        >
          <template v-slot:item.collected_at="{ item }">
            <span class="hist-cell-time">{{
              formatDateTime(item.collected_at)
            }}</span>
          </template>
          <template v-slot:item.metric_type="{ item }">
            <span class="hist-metric-badge">{{ item.metric_type }}</span>
          </template>
          <template v-slot:item.value="{ value, item }">
            <span class="hist-cell-value">{{
              formatValue(value, item?.unit)
            }}</span>
          </template>
          <template v-slot:item.identifier="{ item }">
            <span class="hist-cell-id">{{ item.identifier || "—" }}</span>
          </template>
        </v-data-table-server>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hist-loading {
  display: flex;
  justify-content: center;
  padding: 60px;
}

/* ─── Toolbar ──────────────────────────────────────────── */
.hist-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.hist-toolbar__selects {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1;
}
.hist-select {
  width: 160px;
}
@media (max-width: 600px) {
  .hist-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .hist-toolbar__selects {
    flex-direction: column;
  }
  .hist-select {
    width: 100%;
  }
}

/* ─── Summary bar ──────────────────────────────────────── */
.hist-summary {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 12px;
  padding: 12px 16px;
  margin-bottom: 16px;
}
.hist-summary__range {
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.hist-summary__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hist-chip {
  display: inline-flex;
  align-items: center;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.5);
  cursor: pointer;
  transition: all 0.12s;
  border: 1px solid transparent;
}
.hist-chip:hover {
  color: rgba(var(--v-theme-on-surface), 0.8);
}
.hist-chip--active {
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  border-color: rgba(var(--v-theme-primary), 0.2);
}
.hist-chip--total {
  background: rgba(var(--v-theme-primary), 0.07);
  color: rgb(var(--v-theme-primary));
}
.hist-chip__count {
  font-weight: 800;
  margin-left: 5px;
  font-variant-numeric: tabular-nums;
}

/* ─── Chart card ───────────────────────────────────────── */
.hist-chart-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
}
.hist-chart-card__header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  font-size: 0.78rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.hist-chart-card__icon {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hist-chart-card__icon--cpu {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.hist-chart-card__icon--memory {
  background: rgba(167, 139, 250, 0.12);
  color: #a78bfa;
}
.hist-chart-card__body {
  padding: 16px 18px;
  height: 240px;
}
@media (max-width: 768px) {
  .hist-chart-card__body {
    height: 180px;
    padding: 12px 14px;
  }
}
@media (max-width: 480px) {
  .hist-chart-card__body {
    height: 140px;
  }
}

/* ─── Table card ───────────────────────────────────────── */
.hist-table-card {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow-x: auto;
}
.hist-table-card__header {
  display: flex;
  align-items: center;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.hist-table {
  background: transparent !important;
}

.hist-cell-time {
  font-family: monospace;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
.hist-metric-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}
.hist-cell-value {
  font-size: 0.8rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-variant-numeric: tabular-nums;
}
.hist-cell-id {
  font-family: monospace;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
</style>

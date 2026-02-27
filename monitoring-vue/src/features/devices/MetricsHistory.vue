<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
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
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { useChartOptions } from "@composables/useChartOptions";
import moment from "moment";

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
const { getStatusColor } = useDeviceStatus();
const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();

const deviceId = route.params.id as string;
const device = ref<any>(null);
const loading = ref(true);
const historyResponse = ref<any>({ data: [], meta: {} });
const chartDataResponse = ref<any>({});
const timeframe = ref(60); // minutes

const timeframeOptions = [
  { title: "Last 1 Hour", value: 60 },
  { title: "Last 6 Hours", value: 360 },
  { title: "Last 24 Hours", value: 1440 },
  { title: "Last 7 Days", value: 10080 },
];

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
    const ts = m.timestamp;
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

const fetchHistory = async () => {
  loading.value = true;
  try {
    const hours = Math.ceil(timeframe.value / 60);
    const [devRes, tableRes, chartRes] = await Promise.all([
      deviceService.getById(deviceId),
      deviceService.getMetricsHistory(deviceId, { hours, limit: 50 }),
      deviceService.getMetrics(deviceId, { hours, limit: 1000 }),
    ]);

    device.value = devRes.device;
    historyResponse.value = tableRes;
    chartDataResponse.value = chartRes;
  } catch (err) {
    console.error("Failed to fetch history:", err);
  } finally {
    loading.value = false;
  }
};

onMounted(fetchHistory);

const refresh = () => fetchHistory();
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
              <div style="width: 250px">
                <v-select
                  v-model="timeframe"
                  :items="timeframeOptions"
                  label="Time Range"
                  hide-details
                  density="compact"
                  variant="outlined"
                  @update:model-value="fetchHistory"
                />
              </div>
            </div>
          </v-card>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12" md="6">
          <v-card class="pa-4 border" variant="flat">
            <div class="text-subtitle-1 font-weight-bold mb-4">
              CPU Utilization (%)
            </div>
            <div style="height: 300px">
              <Line :data="cpuChartData" :options="chartOptions" />
            </div>
          </v-card>
        </v-col>
        <v-col cols="12" md="6">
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
            <v-data-table
              :headers="[
                { title: 'Timestamp', key: 'collected_at' },
                { title: 'Metric', key: 'metric_type' },
                { title: 'Value', key: 'value' },
                { title: 'Identifier', key: 'identifier' },
              ]"
              :items="historyResponse.data"
              :loading="loading"
              hover
              density="comfortable"
            >
              <template v-slot:item.collected_at="{ item }">
                {{ moment(item.collected_at).format("lll") }}
              </template>
              <template v-slot:item.metric_type="{ item }">
                <v-chip size="x-small" label class="text-uppercase">{{
                  item.metric_type
                }}</v-chip>
              </template>
              <template v-slot:item.value="{ item }">
                <span class="font-weight-bold"
                  >{{ parseFloat(item.value).toFixed(2) }}{{ item.unit }}</span
                >
              </template>
            </v-data-table>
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

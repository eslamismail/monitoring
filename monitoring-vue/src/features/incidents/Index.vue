<script setup lang="ts">
import { ref, onMounted, watch, onUnmounted } from "vue";
import moment from "moment";
import { useRouter, useRoute } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import StatCard from "@common/StatCard.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { incidentService, deviceService } from "@api";
import { useSocket } from "@composables/useSocket";
import { formatRelativeTime } from "@utils/format";
import type { Incident, PaginatedResponse } from "@types";
// IncidentAnalysisModal import removed

const router = useRouter();
const route = useRoute();
const {
  getSeverityColor,
  getSeverityIcon,
  getIncidentStatusColor,
  getIncidentStatusIcon,
} = useDeviceStatus();
const { on } = useSocket();

const incidents = ref<PaginatedResponse<Incident>>({
  data: [],
  meta: {
    total: 0,
    per_page: 15,
    current_page: 1,
    last_page: 1,
    first_page: 1,
    first_page_url: "",
    last_page_url: "",
    next_page_url: null,
    previous_page_url: null,
  },
});
const stats = ref({ open: 0, acknowledged: 0, resolved: 0 });
const devices = ref<any[]>([]);
const loading = ref(false);

const filterStatus = ref<string>("");
const filterSeverity = ref<string | null>(null);
const filterDevice = ref<number | null>(null);
const filterMetricType = ref<string | null>(null);
const filterSource = ref<string>("all"); // 'all', 'system', 'ai'

const fetchData = async (page = 1) => {
  loading.value = true;
  try {
    const params = {
      page,
      status: filterStatus.value || undefined,
      severity: filterSeverity.value || undefined,
      device_id: filterDevice.value || undefined,
      metric_type:
        filterSource.value === "ai"
          ? "ai_anomaly"
          : filterMetricType.value || undefined,
      exclude_metric_type:
        filterSource.value === "system" ? "ai_anomaly" : undefined,
    };
    const [incRes, statsRes, devicesRes] = await Promise.all([
      incidentService.getAll(params),
      incidentService.getStats(),
      devices.value.length === 0
        ? deviceService.getAll()
        : Promise.resolve(null),
    ]);

    if (incRes.data) incidents.value.data = incRes.data;
    if (incRes.meta) incidents.value.meta = incRes.meta;
    stats.value = {
      open: statsRes.open,
      acknowledged: statsRes.acknowledged,
      resolved: statsRes.resolved_24h,
    };

    if (devicesRes) {
      devices.value = devicesRes.data || devicesRes;
    }
  } catch (err) {
    console.error("Failed to fetch incidents:", err);
  } finally {
    loading.value = false;
  }
};

// Duplicate import removed

const onAlertTriggered = (event: any) => {
  // Respect current source filter
  if (filterSource.value === "system" && event.metric_type === "ai_anomaly")
    return;
  if (filterSource.value === "ai" && event.metric_type !== "ai_anomaly") return;

  // Only add to the list if we are viewing page 1 and (looking at open incidents or all incidents)
  const isViewingOpen = filterStatus.value === "open" || !filterStatus.value;
  const isFirstPage = incidents.value.meta?.current_page === 1;

  if (isViewingOpen && isFirstPage) {
    if (!incidents.value.data) incidents.value.data = [];
    incidents.value.data.unshift({
      id: event.incident_id,
      device_name: event.device_name,
      message: event.message,
      severity: event.severity,
      status: "open" as const,
      metric_type: event.metric_type,
      triggered_at: event.updated_at || moment().toISOString(),
    } as unknown as Incident);
    // Pop the last one if we exceed the page items
    if (incidents.value.data.length > 15) {
      incidents.value.data.pop();
    }
  }
  stats.value.open++;
};

const onIncidentUpdated = (event: any) => {
  // Find the incident in the current table page
  const idx = incidents.value.data.findIndex(
    (inc) => inc.id === event.incident_id,
  );

  if (idx !== -1) {
    if (filterStatus.value && filterStatus.value !== event.status) {
      incidents.value.data.splice(idx, 1);
    } else {
      incidents.value.data[idx].status = event.status;
    }
  }

  // Always update global stats at the top
  if (event.stats) {
    stats.value.open = event.stats.open;
    stats.value.acknowledged = event.stats.acknowledged;
    stats.value.resolved = event.stats.resolved_24h;
  }
};

onMounted(() => {
  const initialPage = parseInt(route.query.page as string) || 1;
  fetchData(initialPage);

  on("alert.triggered", onAlertTriggered);
  on("incident.updated", onIncidentUpdated);
});

onUnmounted(() => {});

watch(
  [filterStatus, filterSeverity, filterDevice, filterMetricType, filterSource],
  () => {
    // Reset page to 1 in URL when filters change
    router.push({
      query: { ...route.query, page: "1" },
    });
    fetchData(1);
  },
);

watch(
  () => route.query.page,
  (newPage) => {
    const page = parseInt(newPage as string) || 1;
    if (page !== incidents.value.meta?.current_page) {
      fetchData(page);
    }
  },
);

const acknowledgeIncident = async (id: number | string) => {
  try {
    await incidentService.acknowledge(id);
  } catch (err: any) {
    console.error("Acknowledge failed:", err);
  }
};

const resolveIncident = async (id: number | string) => {
  try {
    await incidentService.resolve(id);
  } catch (err: any) {
    console.error("Resolve failed:", err);
  }
};

const onPageChange = (page: number) => {
  router.push({
    query: { ...route.query, page: page.toString() },
  });
};

const isForensicAvailable = (item: Incident) => {
  const msg = item.message?.toLowerCase() || "";
  return msg.includes("validation failed") || msg.includes("anomaly detected");
};

const openAnalysis = (id: number) => {
  router.push({ name: "incidents.forensic", params: { id } });
};

const tableHeaders = [
  { title: "Source", key: "source", sortable: false },
  { title: "Severity", key: "severity", sortable: false },
  { title: "Device", key: "device", sortable: false },
  { title: "Message", key: "message", sortable: false },
  { title: "Status", key: "status", sortable: false },
  { title: "Triggered", key: "triggered_at", sortable: false },
  { title: "Actions", key: "actions", sortable: false, align: "end" },
];
</script>

<template>
  <div>
    <PageHeader
      title="System Incidents"
      subtitle="Manage resource monitoring alerts"
    />

    <v-row class="mb-4">
      <v-col cols="4"
        ><StatCard
          :value="stats.open"
          label="Open"
          icon="mdi-alert-circle-outline"
          color="error"
          clickable
          :loading="loading"
          @click="filterStatus = 'open'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.acknowledged"
          label="Acknowledged"
          icon="mdi-eye-check-outline"
          color="warning"
          clickable
          :loading="loading"
          @click="filterStatus = 'acknowledged'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.resolved"
          label="Resolved"
          icon="mdi-check-circle-outline"
          color="success"
          clickable
          :loading="loading"
          @click="filterStatus = 'resolved'"
      /></v-col>
    </v-row>

    <FilterBar>
      <v-col cols="12" sm="3">
        <v-select
          v-model="filterStatus"
          label="Status"
          :items="['open', 'acknowledged', 'resolved']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="3">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="3">
        <v-select
          v-model="filterDevice"
          label="Device"
          :items="devices"
          item-title="name"
          item-value="id"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="3">
        <v-select
          v-model="filterMetricType"
          label="Metric Type"
          :items="[
            { title: 'CPU', value: 'cpu' },
            { title: 'Memory', value: 'memory' },
            { title: 'Disk', value: 'disk' },
            { title: 'Uptime', value: 'uptime' },
            { title: 'Offline', value: 'offline' },
            { title: 'AI Anomaly', value: 'ai_anomaly' },
          ]"
          item-title="title"
          item-value="value"
          clearable
          hide-details
          :disabled="filterSource === 'ai'"
        />
      </v-col>
      <v-col cols="12" sm="3">
        <v-select
          v-model="filterSource"
          label="Source"
          :items="[
            { title: 'All Incidents', value: 'all' },
            { title: 'System Only', value: 'system' },
            { title: 'AI Insights Only', value: 'ai' },
          ]"
          item-title="title"
          item-value="value"
          hide-details
        />
      </v-col>
    </FilterBar>

    <EmptyState
      v-if="!loading && incidents.data.length === 0"
      title="No Incidents"
      subtitle="All systems normal"
      icon="mdi-check-circle"
      icon-color="success"
    />

    <v-card v-else class="mt-4">
      <v-data-table
        :loading="loading"
        :headers="tableHeaders"
        :items="incidents.data"
        hover
        hide-default-footer
        :items-per-page="15"
        @click:row="
          (_e: any, { item }: any) =>
            router.push({
              name: 'incidents.show',
              params: { id: (item as any).id },
            })
        "
        class="cursor-pointer"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row-divider@5"></v-skeleton-loader>
        </template>
        <template v-slot:item.source="{ item }">
          <v-chip
            :color="
              item.alert?.metric_type === 'ai_anomaly'
                ? 'purple-darken-1'
                : 'blue-grey-darken-1'
            "
            size="small"
            variant="flat"
          >
            <v-icon start size="14">
              {{
                item.alert?.metric_type === "ai_anomaly"
                  ? "mdi-brain"
                  : "mdi-lightning-bolt"
              }}
            </v-icon>
            {{ item.alert?.metric_type === "ai_anomaly" ? "AI" : "System" }}
          </v-chip>
        </template>

        <template v-slot:item.severity="{ item }">
          <v-chip :color="getSeverityColor(item.severity)" size="small">
            <v-icon start size="14">{{
              getSeverityIcon(item.severity)
            }}</v-icon>
            {{ item.severity }}
          </v-chip>
        </template>

        <template v-slot:item.device="{ item }">
          {{ item.device?.name || item.device_name }}
        </template>

        <template v-slot:item.status="{ item }">
          <v-chip
            :color="getIncidentStatusColor(item.status)"
            size="small"
            variant="tonal"
          >
            <v-icon start size="14">{{
              getIncidentStatusIcon(item.status)
            }}</v-icon>
            {{ item.status }}
          </v-chip>
        </template>

        <template v-slot:item.triggered_at="{ item }">
          <span class="text-caption">{{
            formatRelativeTime(item.triggered_at)
          }}</span>
        </template>

        <template v-slot:item.actions="{ item }">
          <div class="d-flex justify-end align-center" @click.stop>
            <v-btn
              v-if="isForensicAvailable(item)"
              color="error"
              variant="flat"
              size="small"
              class="pulse-button mr-2"
              @click="openAnalysis(item.id)"
            >
              <v-icon start>mdi-magnify-scan</v-icon>
              View Incident Report
            </v-btn>
            <v-btn
              v-if="item.status === 'open'"
              icon
              variant="text"
              color="warning"
              @click="acknowledgeIncident(item.id)"
              ><v-icon>mdi-eye</v-icon></v-btn
            >
            <v-btn
              v-if="item.status !== 'resolved'"
              icon
              variant="text"
              color="success"
              @click="resolveIncident(item.id)"
              ><v-icon>mdi-check</v-icon></v-btn
            >
          </div>
        </template>

        <template #bottom></template>
      </v-data-table>
      <v-divider v-if="incidents.meta?.total > incidents.meta?.per_page" />
      <div
        v-if="incidents.meta?.total > incidents.meta?.per_page"
        class="pa-4 d-flex justify-center"
      >
        <v-pagination
          :model-value="incidents.meta.current_page"
          :length="incidents.meta.last_page"
          @update:model-value="onPageChange"
          total-visible="7"
          rounded="lg"
          variant="flat"
          density="comfortable"
        />
      </div>
    </v-card>

    <!-- IncidentAnalysisModal removed -->
  </div>
</template>

<style scoped>
.pulse-button {
  animation: pulse-red 2s infinite;
  font-weight: bold;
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

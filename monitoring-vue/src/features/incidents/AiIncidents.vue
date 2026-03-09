<script setup lang="ts">
import { ref, onMounted, watch, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import StatCard from "@common/StatCard.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { incidentService, deviceService } from "@api";
import socket from "@utils/socket";
import moment from "moment";
import type { Incident, PaginatedResponse } from "@types";

const router = useRouter();
const {
  getSeverityColor,
  getSeverityIcon,
  getIncidentStatusColor,
  getIncidentStatusIcon,
} = useDeviceStatus();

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

const fetchData = async (page = 1) => {
  loading.value = true;
  try {
    const params = {
      page,
      status: filterStatus.value || undefined,
      severity: filterSeverity.value || undefined,
      device_id: filterDevice.value || undefined,
      metric_type: "ai_anomaly",
    };
    const [incRes, statsRes, devicesRes] = await Promise.all([
      incidentService.getAll(params),
      incidentService.getStats(),
      devices.value.length === 0
        ? deviceService.getAll()
        : Promise.resolve(null),
    ]);

    incidents.value = incRes;
    // Note: Stats are global for now, could be filtered in future
    stats.value = {
      open: statsRes.open,
      acknowledged: statsRes.acknowledged,
      resolved: statsRes.resolved_24h,
    };

    if (devicesRes) {
      devices.value = devicesRes.data || devicesRes;
    }
  } catch (err) {
    console.error("Failed to fetch AI incidents:", err);
  } finally {
    loading.value = false;
  }
};

const onAlertTriggered = (event: any) => {
  if (event.metric_type !== "ai_anomaly") return;

  const isViewingOpen = filterStatus.value === "open" || !filterStatus.value;
  const isFirstPage = incidents.value.meta?.current_page === 1;

  if (isViewingOpen && isFirstPage) {
    if (!incidents.value.data) incidents.value.data = [];
    incidents.value.data.unshift({
      id: event.incident_id,
      device: { name: event.device_name },
      message: event.message,
      severity: event.severity,
      status: "open" as const,
      triggered_at: event.updated_at || new Date().toISOString(),
    } as Incident);
    if (incidents.value.data.length > 15) {
      incidents.value.data.pop();
    }
  }
};

const onIncidentUpdated = (event: any) => {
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

  if (event.stats) {
    stats.value.open = event.stats.open;
    stats.value.acknowledged = event.stats.acknowledged;
    stats.value.resolved = event.stats.resolved_24h;
  }
};

onMounted(() => {
  fetchData();
  socket.on("alert.triggered", onAlertTriggered);
  socket.on("incident.updated", onIncidentUpdated);
});

onUnmounted(() => {
  socket.off("alert.triggered", onAlertTriggered);
  socket.off("incident.updated", onIncidentUpdated);
});

watch([filterStatus, filterSeverity, filterDevice], () => fetchData(1));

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

const onPageChange = (page: number) => fetchData(page);

const openAnalysis = (id: number) => {
  router.push({ name: "incidents.forensic", params: { id } });
};

const tableHeaders = [
  { title: "Severity", key: "severity", sortable: false },
  { title: "Device", key: "device", sortable: false },
  { title: "Anomaly Details", key: "message", sortable: false },
  { title: "Status", key: "status", sortable: false },
  { title: "Detected At", key: "triggered_at", sortable: false },
  { title: "Actions", key: "actions", sortable: false, align: "end" },
];
</script>

<template>
  <div>
    <PageHeader
      title="AI Detected Incidents"
      subtitle="Intelligent anomaly monitoring and forensic analysis"
    />

    <v-row class="mb-4">
      <v-col cols="12" md="4">
        <StatCard
          :value="stats.open"
          label="Open Anomalies"
          icon="mdi-brain-marker"
          color="error"
          variant="outlined"
          clickable
          @click="filterStatus = 'open'"
        />
      </v-col>
      <v-col cols="12" md="4">
        <StatCard
          :value="stats.acknowledged"
          label="Under Review"
          icon="mdi-brain-check"
          color="warning"
          variant="outlined"
          clickable
          @click="filterStatus = 'acknowledged'"
        />
      </v-col>
      <v-col cols="12" md="4">
        <StatCard
          :value="stats.resolved"
          label="Resolved"
          icon="mdi-shield-check"
          color="success"
          variant="outlined"
          clickable
          @click="filterStatus = 'resolved'"
        />
      </v-col>
    </v-row>

    <FilterBar>
      <v-col cols="12" sm="4">
        <v-select
          v-model="filterStatus"
          label="Status"
          :items="['open', 'acknowledged', 'resolved']"
          clearable
          hide-details
          variant="filled"
        />
      </v-col>
      <v-col cols="12" sm="4">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
          variant="filled"
        />
      </v-col>
      <v-col cols="12" sm="4">
        <v-select
          v-model="filterDevice"
          label="Device"
          :items="devices"
          item-title="name"
          item-value="id"
          clearable
          hide-details
          variant="filled"
        />
      </v-col>
    </FilterBar>

    <EmptyState
      v-if="incidents.data.length === 0"
      title="No AI Anomalies Detected"
      subtitle="AI engine reports system stability within normal variance."
      icon="mdi-brain"
      icon-color="primary"
    />

    <v-card v-else class="mt-4 border">
      <v-data-table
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
        <template v-slot:item.severity="{ item }">
          <v-chip
            :color="getSeverityColor(item.severity)"
            size="small"
            variant="flat"
          >
            <v-icon start size="14">{{
              getSeverityIcon(item.severity)
            }}</v-icon>
            {{ item.severity }}
          </v-chip>
        </template>

        <template v-slot:item.device="{ item }">
          <div class="font-weight-medium text-primary">
            {{ item.device?.name || item.device_name }}
          </div>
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
          <span class="text-caption font-tabular">{{
            moment(item.triggered_at).format("MMM D, HH:mm")
          }}</span>
          <div class="text-caption text-medium-emphasis">
            {{ moment(item.triggered_at).fromNow() }}
          </div>
        </template>

        <template v-slot:item.actions="{ item }">
          <div class="d-flex justify-end align-center" @click.stop>
            <v-btn
              color="error"
              variant="flat"
              size="small"
              class="pulse-button mr-2"
              @click="openAnalysis(item.id)"
            >
              <v-icon start>mdi-magnify-scan</v-icon>
              Investigate
            </v-btn>
            <v-btn
              v-if="item.status === 'open'"
              icon="mdi-eye-outline"
              variant="text"
              color="warning"
              size="small"
              @click="acknowledgeIncident(item.id)"
            />
            <v-btn
              v-if="item.status !== 'resolved'"
              icon="mdi-check-circle-outline"
              variant="text"
              color="success"
              size="small"
              @click="resolveIncident(item.id)"
            />
          </div>
        </template>
        <template #bottom></template>
      </v-data-table>

      <v-divider
        v-if="incidents.meta?.last_page && incidents.meta.last_page > 1"
      />
      <div
        v-if="incidents.meta?.last_page && incidents.meta.last_page > 1"
        class="pa-4 d-flex justify-center"
      >
        <v-pagination
          v-model="incidents.meta.current_page"
          :length="incidents.meta.last_page"
          @update:model-value="onPageChange"
          total-visible="7"
          density="comfortable"
        />
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.pulse-button {
  animation: pulse-red 2s infinite;
  font-weight: bold;
}
.font-tabular {
  font-variant-numeric: tabular-nums;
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

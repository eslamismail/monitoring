<script setup lang="ts">
import { ref, onMounted, watch, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import StatCard from "@common/StatCard.vue";
import EmptyState from "@base/EmptyState.vue";
import FilterBar from "@common/FilterBar.vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { incidentService } from "@api";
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
const loading = ref(false);
const filterStatus = ref<string>("");
const filterSeverity = ref<string | null>(null);

const fetchData = async (page = 1) => {
  loading.value = true;
  try {
    const params = {
      page,
      status: filterStatus.value || undefined,
      severity: filterSeverity.value || undefined,
    };
    const [incRes, statsRes] = await Promise.all([
      incidentService.getAll(params),
      incidentService.getStats(),
    ]);
    incidents.value = incRes;
    stats.value = {
      open: statsRes.open,
      acknowledged: statsRes.acknowledged,
      resolved: statsRes.resolved_24h,
    };
  } catch (err) {
    console.error("Failed to fetch incidents:", err);
  } finally {
    loading.value = false;
  }
};

// Duplicate import removed

const onAlertTriggered = (event: any) => {
  // Only add to the list if we are viewing page 1 and (looking at open incidents or all incidents)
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
  fetchData();

  socket.on("alert.triggered", onAlertTriggered);
  socket.on("incident.updated", onIncidentUpdated);
});

onUnmounted(() => {
  socket.off("alert.triggered", onAlertTriggered);
  socket.off("incident.updated", onIncidentUpdated);
});

watch([filterStatus, filterSeverity], () => fetchData(1));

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

const tableHeaders = [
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
    <PageHeader title="Incidents" subtitle="Manage monitoring alerts" />

    <v-row class="mb-4">
      <v-col cols="4"
        ><StatCard
          :value="stats.open"
          label="Open"
          icon="mdi-alert-circle-outline"
          color="error"
          clickable
          @click="filterStatus = 'open'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.acknowledged"
          label="Acknowledged"
          icon="mdi-eye-check-outline"
          color="warning"
          clickable
          @click="filterStatus = 'acknowledged'"
      /></v-col>
      <v-col cols="4"
        ><StatCard
          :value="stats.resolved"
          label="Resolved"
          icon="mdi-check-circle-outline"
          color="success"
          clickable
          @click="filterStatus = 'resolved'"
      /></v-col>
    </v-row>

    <FilterBar>
      <v-col cols="6">
        <v-select
          v-model="filterStatus"
          label="Status"
          :items="['open', 'acknowledged', 'resolved']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="6">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
        />
      </v-col>
    </FilterBar>

    <EmptyState
      v-if="incidents.data.length === 0"
      title="No Incidents"
      subtitle="All systems normal"
      icon="mdi-check-circle"
      icon-color="success"
    />

    <v-card v-else class="mt-4">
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
            moment(item.triggered_at).fromNow()
          }}</span>
        </template>

        <template v-slot:item.actions="{ item }">
          <div class="d-flex justify-end" @click.stop>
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
        />
      </div>
    </v-card>
  </div>
</template>

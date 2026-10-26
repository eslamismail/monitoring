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
import { useMonitoringStore } from "@stores/monitoring";
import { formatRelativeTime } from "@utils/format";
import type { Incident, PaginatedResponse } from "@types";

const router = useRouter();
const route = useRoute();
const { getSeverityIcon, getIncidentStatusIcon } = useDeviceStatus();
const { on } = useSocket();
const monitoringStore = useMonitoringStore();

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

const filterStatus = ref<string | null>((route.query.status as string) || null);
const filterSeverity = ref<string | null>(
  (route.query.severity as string) || null,
);
const filterDevice = ref<number | null>(
  parseInt(route.query.device_id as string) || null,
);
const filterMetricType = ref<string | null>(
  (route.query.metric_type as string) || null,
);
const filterSource = ref<string>((route.query.source as string) || "all");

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
    monitoringStore.setOpenIncidentsCount(Number(statsRes.open ?? 0));
    if (devicesRes) devices.value = devicesRes.data || devicesRes;
  } catch (err) {
  } finally {
    loading.value = false;
  }
};

const onAlertTriggered = (event: any) => {
  if (filterSource.value === "system" && event.metric_type === "ai_anomaly")
    return;
  if (filterSource.value === "ai" && event.metric_type !== "ai_anomaly") return;

  // Deduplicate: check if this incident already exists in our list
  if (incidents.value.data.some((inc) => inc.id === event.incident_id)) return;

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
    if (incidents.value.data.length > 15) incidents.value.data.pop();
  }
  stats.value.open++;
};

const onIncidentUpdated = (event: any) => {
  const idx = incidents.value.data.findIndex(
    (inc) => inc.id === event.incident_id,
  );
  if (idx !== -1) {
    if (filterStatus.value && filterStatus.value !== event.status)
      incidents.value.data.splice(idx, 1);
    else incidents.value.data[idx].status = event.status;
  }
  if (event.stats) {
    stats.value.open = event.stats.open;
    stats.value.acknowledged = event.stats.acknowledged;
    stats.value.resolved = event.stats.resolved_24h;
    monitoringStore.setOpenIncidentsCount(Number(event.stats.open ?? 0));
  }
};

onMounted(() => {
  on("alert.triggered", onAlertTriggered);
  on("incident.updated", onIncidentUpdated);
});
onUnmounted(() => {});

watch(
  [filterStatus, filterSeverity, filterDevice, filterMetricType, filterSource],
  () => {
    const query: any = {
      ...route.query,
      page: "1",
      status: filterStatus.value || undefined,
      severity: filterSeverity.value || undefined,
      device_id: filterDevice.value?.toString() || undefined,
      metric_type: filterMetricType.value || undefined,
      source: filterSource.value !== "all" ? filterSource.value : undefined,
    };

    // Clean up undefined/null keys
    Object.keys(query).forEach((key) => {
      if (query[key] === undefined || query[key] === null) delete query[key];
    });

    // Only push if query actually changed to avoid redundant history entries
    router.push({ query });
  },
);

watch(
  () => route.query,
  () => {
    // Update refs from query if they differ (e.g. on browser back/forward or initial load)
    filterStatus.value = (route.query.status as string) || null;
    filterSeverity.value = (route.query.severity as string) || null;
    filterDevice.value = route.query.device_id
      ? parseInt(route.query.device_id as string)
      : null;
    filterMetricType.value = (route.query.metric_type as string) || null;
    filterSource.value = (route.query.source as string) || "all";

    const p = parseInt(route.query.page as string) || 1;
    fetchData(p);
  },
  { deep: true, immediate: true },
);

const acknowledgeIncident = async (id: number | string) => {
  const numericId = typeof id === "string" ? parseInt(id, 10) : id;
  const idx = incidents.value.data.findIndex((inc) => inc.id === numericId);
  const prevStatus = idx !== -1 ? incidents.value.data[idx].status : null;

  // Immediate optimistic update
  if (idx !== -1) {
    if (filterStatus.value && filterStatus.value !== "acknowledged") {
      incidents.value.data.splice(idx, 1);
    } else {
      incidents.value.data[idx].status = "acknowledged";
    }
  }
  if (prevStatus === "open") {
    stats.value.open = Math.max(0, stats.value.open - 1);
    stats.value.acknowledged = (stats.value.acknowledged || 0) + 1;
    monitoringStore.decrementOpenIncidents();
  }

  try {
    const res = await incidentService.acknowledge(id);
    if (res?.stats) {
      stats.value.open = res.stats.open;
      stats.value.acknowledged = res.stats.acknowledged;
      stats.value.resolved = res.stats.resolved_24h;
      monitoringStore.setOpenIncidentsCount(Number(res.stats.open ?? 0));
    } else {
      await monitoringStore.fetchOpenIncidentsCount();
    }
  } catch (err: any) {
    fetchData(incidents.value.meta?.current_page || 1);
    monitoringStore.fetchOpenIncidentsCount();
  }
};

const resolveIncident = async (id: number | string) => {
  const numericId = typeof id === "string" ? parseInt(id, 10) : id;
  const idx = incidents.value.data.findIndex((inc) => inc.id === numericId);
  const prevStatus = idx !== -1 ? incidents.value.data[idx].status : null;

  // Immediate optimistic update
  if (idx !== -1) {
    if (filterStatus.value && filterStatus.value !== "resolved") {
      incidents.value.data.splice(idx, 1);
    } else {
      incidents.value.data[idx].status = "resolved";
    }
  }
  if (prevStatus === "open") {
    stats.value.open = Math.max(0, stats.value.open - 1);
    monitoringStore.decrementOpenIncidents();
  } else if (prevStatus === "acknowledged") {
    stats.value.acknowledged = Math.max(0, stats.value.acknowledged - 1);
  }
  stats.value.resolved = (stats.value.resolved || 0) + 1;

  try {
    const res = await incidentService.resolve(id);
    if (res?.stats) {
      stats.value.open = res.stats.open;
      stats.value.acknowledged = res.stats.acknowledged;
      stats.value.resolved = res.stats.resolved_24h;
      monitoringStore.setOpenIncidentsCount(Number(res.stats.open ?? 0));
    } else {
      await monitoringStore.fetchOpenIncidentsCount();
    }
  } catch (err: any) {
    fetchData(incidents.value.meta?.current_page || 1);
    monitoringStore.fetchOpenIncidentsCount();
  }
};
const onPageChange = (page: number) => {
  router.push({ query: { ...route.query, page: page.toString() } });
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
  { title: "", key: "actions", sortable: false, align: "end" },
];
</script>

<template>
  <div>
    <PageHeader
      title="System Incidents"
      subtitle="Monitor and resolve infrastructure alerts in real-time"
    />

    <!-- Stats -->
    <v-row class="mb-5">
      <v-col cols="12" sm="4">
        <StatCard
          :value="stats.open"
          label="Open"
          icon="mdi-alert-circle-outline"
          color="error"
          clickable
          :loading="loading"
          @click="filterStatus = 'open'"
        />
      </v-col>
      <v-col cols="12" sm="4">
        <StatCard
          :value="stats.acknowledged"
          label="Acknowledged"
          icon="mdi-eye-check-outline"
          color="warning"
          clickable
          :loading="loading"
          @click="filterStatus = 'acknowledged'"
        />
      </v-col>
      <v-col cols="12" sm="4">
        <StatCard
          :value="stats.resolved"
          label="Resolved (24h)"
          icon="mdi-check-circle-outline"
          color="success"
          clickable
          :loading="loading"
          @click="filterStatus = 'resolved'"
        />
      </v-col>
    </v-row>

    <!-- Filters -->
    <FilterBar>
      <v-col cols="12" sm="4" md="2">
        <v-select
          v-model="filterStatus"
          label="Status"
          :items="['open', 'acknowledged', 'resolved']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="4" md="2">
        <v-select
          v-model="filterSeverity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          clearable
          hide-details
        />
      </v-col>
      <v-col cols="12" sm="4" md="3">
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
      <v-col cols="12" sm="6" md="2">
        <v-select
          v-model="filterMetricType"
          label="Metric"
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
      <v-col cols="12" sm="6" md="3">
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
      subtitle="All systems are nominal — no matching incidents found."
      icon="mdi-shield-check-outline"
      icon-color="success"
    />

    <div v-else class="incidents-table-wrap mt-4">
      <v-data-table
        :loading="loading"
        :headers="tableHeaders"
        :items="incidents.data"
        hover
        hide-default-footer
        :items-per-page="15"
        @click:row="
          (_e: any, { item }: any) =>
            router.push({ name: 'incidents.show', params: { id: item.id } })
        "
        class="incidents-table"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row-divider@5" />
        </template>

        <template v-slot:item.source="{ item }">
          <span
            class="source-chip"
            :class="
              item.alert?.metric_type === 'ai_anomaly'
                ? 'source-chip--ai'
                : 'source-chip--system'
            "
          >
            <v-icon size="12">{{
              item.alert?.metric_type === "ai_anomaly"
                ? "mdi-brain"
                : "mdi-lightning-bolt"
            }}</v-icon>
            {{ item.alert?.metric_type === "ai_anomaly" ? "AI" : "System" }}
          </span>
        </template>

        <template v-slot:item.severity="{ item }">
          <span
            class="severity-chip"
            :class="`severity-chip--${item.severity}`"
          >
            <v-icon size="12">{{ getSeverityIcon(item.severity) }}</v-icon>
            {{ item.severity }}
          </span>
        </template>

        <template v-slot:item.device="{ item }">
          <span class="text-sm font-weight-medium">{{
            item.device?.name || item.device_name
          }}</span>
        </template>

        <template v-slot:item.message="{ item }">
          <span class="incident-msg">{{ item.message }}</span>
        </template>

        <template v-slot:item.status="{ item }">
          <span class="status-chip" :class="`status-chip--${item.status}`">
            <v-icon size="12">{{ getIncidentStatusIcon(item.status) }}</v-icon>
            {{ item.status }}
          </span>
        </template>

        <template v-slot:item.triggered_at="{ item }">
          <span
            class="text-caption"
            style="color: rgba(var(--v-theme-on-surface), 0.4)"
          >
            {{ formatRelativeTime(item.triggered_at) }}
          </span>
        </template>

        <template v-slot:item.actions="{ item }">
          <div class="d-flex justify-end align-center gap-1" @click.stop>
            <v-btn
              v-if="isForensicAvailable(item)"
              color="error"
              variant="flat"
              size="x-small"
              rounded="lg"
              class="pulse-btn"
              @click="openAnalysis(item.id)"
            >
              <v-icon start size="11">mdi-magnify-scan</v-icon>Report
            </v-btn>
            <v-btn
              v-if="item.status === 'open'"
              icon
              variant="text"
              color="warning"
              size="small"
              @click="acknowledgeIncident(item.id)"
            >
              <v-icon size="16">mdi-eye</v-icon>
            </v-btn>
            <v-btn
              v-if="item.status !== 'resolved'"
              icon
              variant="text"
              color="success"
              size="small"
              @click="resolveIncident(item.id)"
            >
              <v-icon size="16">mdi-check</v-icon>
            </v-btn>
          </div>
        </template>

        <template #bottom></template>
      </v-data-table>

      <div
        v-if="incidents.meta?.total > incidents.meta?.per_page"
        class="pa-4 d-flex justify-center border-t"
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
    </div>
  </div>
</template>

<style scoped>
.incidents-table-wrap {
  border-radius: 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow-x: auto;
}

.incidents-table {
  background: rgba(var(--v-theme-on-surface), 0.02) !important;
  cursor: pointer;
}

.border-t {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}

/* Source chip */
.source-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.source-chip--ai {
  background: rgba(167, 139, 250, 0.12);
  color: #a78bfa;
}
.source-chip--system {
  background: rgba(96, 165, 250, 0.1);
  color: #60a5fa;
}

/* Severity chip */
.severity-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.severity-chip--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.severity-chip--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.severity-chip--info {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}

/* Status chip */
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.status-chip--open {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.status-chip--acknowledged {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.status-chip--resolved {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}

.incident-msg {
  font-size: 0.825rem;
  color: rgba(var(--v-theme-on-surface), 0.65);
  max-width: 300px;
  min-width: 150px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}

.pulse-btn {
  animation: pulse-red 2s infinite;
}

@keyframes pulse-red {
  0% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.5);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(248, 113, 113, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0);
  }
}
</style>

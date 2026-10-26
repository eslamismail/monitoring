<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { incidentService } from "@api";
import { useMonitoringStore } from "@stores/monitoring";
import { formatDateTime, formatRelativeTime } from "@utils/format";
import type { Incident } from "@types";

const route = useRoute();
const router = useRouter();
const monitoringStore = useMonitoringStore();

const incident = ref<Incident | null>(null);
const history = ref<Incident[]>([]);
const loading = ref(true);
const acknowledging = ref(false);
const resolving = ref(false);

const fetchData = async () => {
  try {
    const [incRes, histRes] = await Promise.all([
      incidentService.getById(route.params.id as string),
      incidentService.getHistory(route.params.id as string),
    ]);
    incident.value = incRes;
    history.value = histRes.data.filter(
      (h: Incident) => h.id !== incident.value?.id,
    );
  } catch (err: any) {
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchData());

const acknowledge = async () => {
  try {
    if (!incident.value) return;
    acknowledging.value = true;
    const prevStatus = incident.value.status;
    incident.value.status = "acknowledged";
    if (prevStatus === "open") {
      monitoringStore.decrementOpenIncidents();
    }
    const res = await incidentService.acknowledge(incident.value.id);
    if (res?.stats) {
      monitoringStore.setOpenIncidentsCount(Number(res.stats.open ?? 0));
    } else {
      await monitoringStore.fetchOpenIncidentsCount();
    }
    fetchData();
  } catch (err: any) {
    fetchData();
    monitoringStore.fetchOpenIncidentsCount();
  } finally {
    acknowledging.value = false;
  }
};

const resolve = async () => {
  try {
    if (!incident.value) return;
    resolving.value = true;
    const prevStatus = incident.value.status;
    incident.value.status = "resolved";
    incident.value.resolved_at = new Date().toISOString();
    if (prevStatus === "open") {
      monitoringStore.decrementOpenIncidents();
    }
    const res = await incidentService.resolve(incident.value.id);
    if (res?.stats) {
      monitoringStore.setOpenIncidentsCount(Number(res.stats.open ?? 0));
    } else {
      await monitoringStore.fetchOpenIncidentsCount();
    }
    fetchData();
  } catch (err: any) {
    fetchData();
    monitoringStore.fetchOpenIncidentsCount();
  } finally {
    resolving.value = false;
  }
};

const isForensicAvailable = (msg: string) => {
  const m = msg?.toLowerCase() || "";
  return m.includes("anomaly") || m.includes("validation failed");
};

// Children array ordered by triggered_at desc
const logRows = computed(() => {
  if (!incident.value) return [];
  const children = (incident.value.children ?? []).map((c: any) => ({
    ...c,
    isParent: false,
  }));
  return children.sort(
    (a, b) =>
      new Date(b.triggered_at).getTime() - new Date(a.triggered_at).getTime(),
  );
});

const logHeaders = [
  { title: "#", key: "id", width: "70px", sortable: false },
  { title: "Date", key: "triggered_at", sortable: true },
  { title: "Value", key: "triggered_value", width: "110px", sortable: true },
  { title: "Message", key: "message", sortable: false },
];

const historyHeaders = [
  { title: "Status", key: "status", sortable: true },
  { title: "Severity", key: "severity", sortable: true },
  { title: "Date", key: "triggered_at", sortable: true },
  { title: "Message", key: "message", sortable: false },
];

const statusIconClass = computed(() => {
  if (!incident.value) return "";
  const s = incident.value.status;
  if (s === "open") return "mdi-alert-circle";
  if (s === "acknowledged") return "mdi-eye-check";
  return "mdi-check-circle";
});

const severityIconClass = computed(() => {
  if (!incident.value) return "";
  const s = incident.value.severity;
  if (s === "critical") return "mdi-alert-decagram";
  if (s === "warning") return "mdi-alert";
  return "mdi-information";
});

const goToIncidents = () => router.push({ name: "incidents.index" });

const goToDevice = () => {
  if (incident.value?.device?.id) {
    router.push({
      name: "devices.show",
      params: { id: incident.value.device.id },
    });
  }
};

const goToForensic = () => {
  if (incident.value?.id) {
    router.push({
      name: "incidents.forensic",
      params: { id: incident.value.id },
    });
  }
};

const goToHistoryTicket = (item: Incident) => {
  router.push({ name: "incidents.show", params: { id: item.id } });
};
</script>

<template>
  <div class="inc-show">
    <!-- Loading -->
    <div v-if="loading" class="inc-skeleton">
      <div class="inc-skel-row">
        <div class="inc-skel-block inc-skel-block--header"></div>
      </div>
      <div class="inc-skel-grid">
        <div class="inc-skel-block inc-skel-block--main"></div>
        <div class="inc-skel-block inc-skel-block--side"></div>
      </div>
    </div>

    <div v-else-if="incident" class="inc-content">
      <!-- Page header -->
      <div class="inc-header">
        <button class="inc-back" @click="goToIncidents">
          <span class="mdi mdi-arrow-left"></span>
        </button>
        <div class="inc-header__body">
          <div class="inc-header__row">
            <h1 class="inc-title">
              Incident <span class="inc-title__num">#{{ incident.id }}</span>
            </h1>
            <span class="inc-badge" :class="`inc-badge--${incident.status}`">
              <span class="mdi" :class="statusIconClass"></span>
              {{ incident.status }}
            </span>
            <span
              class="inc-badge inc-badge--sev"
              :class="`inc-badge--${incident.severity}`"
            >
              <span class="mdi" :class="severityIconClass"></span>
              {{ incident.severity }}
            </span>
          </div>
          <p class="inc-header__msg">{{ incident.message }}</p>
        </div>
      </div>

      <!-- Layout -->
      <div class="inc-layout">
        <!-- Main column -->
        <div class="inc-main">
          <!-- Details card -->
          <div class="inc-card">
            <div class="inc-card__hdr">
              <span class="mdi mdi-information-outline inc-card__ico"></span>
              Incident Details
            </div>
            <div class="inc-details">
              <div class="inc-detail">
                <span class="inc-detail__label">Triggered</span>
                <span class="inc-detail__value">{{
                  formatDateTime(incident.triggered_at)
                }}</span>
              </div>
              <div v-if="incident.acknowledged_at" class="inc-detail">
                <span class="inc-detail__label">Acknowledged</span>
                <span class="inc-detail__value">{{
                  formatDateTime(incident.acknowledged_at)
                }}</span>
              </div>
              <div v-if="incident.resolved_at" class="inc-detail">
                <span class="inc-detail__label">Resolved</span>
                <span class="inc-detail__value">{{
                  formatDateTime(incident.resolved_at)
                }}</span>
              </div>
              <div v-if="incident.triggered_value" class="inc-detail">
                <span class="inc-detail__label">Triggered Value</span>
                <span class="inc-detail__value inc-detail__value--accent">{{
                  incident.triggered_value
                }}</span>
              </div>
              <div v-if="incident.alert?.metric_type" class="inc-detail">
                <span class="inc-detail__label">Metric Type</span>
                <span class="inc-detail__value">{{
                  incident.alert.metric_type
                }}</span>
              </div>
              <div v-if="incident.notes" class="inc-detail">
                <span class="inc-detail__label">Notes</span>
                <span class="inc-detail__value">{{ incident.notes }}</span>
              </div>
            </div>
          </div>

          <!-- Incident Logs -->
          <div class="inc-card inc-card--gap">
            <div class="inc-card__hdr">
              <span
                class="mdi mdi-text-box-search-outline inc-card__ico"
              ></span>
              Incident Occurrence Logs
              <span class="inc-card__count">{{ logRows.length }}</span>
            </div>
            <v-data-table
              :headers="logHeaders"
              :items="logRows"
              :items-per-page="15"
              density="compact"
              class="inc-log-table"
              item-value="id"
            >
              <!-- ID column -->
              <template #item.id="{ item }">
                <div class="log-id-cell">
                  <span class="log-id">#{{ item.id }}</span>
                </div>
              </template>

              <!-- Date column -->
              <template #item.triggered_at="{ item }">
                <span class="log-date">{{
                  formatDateTime(item.triggered_at)
                }}</span>
              </template>

              <!-- Value column -->
              <template #item.triggered_value="{ item }">
                <span class="log-value">{{ item.triggered_value }}</span>
              </template>

              <!-- Message column -->
              <template #item.message="{ item }">
                <span class="log-msg">{{ item.message }}</span>
              </template>
            </v-data-table>
          </div>

          <!-- History table -->
          <div v-if="history.length > 0" class="inc-card inc-card--gap">
            <div class="inc-card__hdr">
              <span class="mdi mdi-history inc-card__ico"></span>
              Device Ticket History
              <span class="inc-card__count">{{ history.length }}</span>
            </div>
            <v-data-table
              :headers="historyHeaders"
              :items="history"
              :items-per-page="10"
              class="inc-v-table"
              hover
              @click:row="(_: any, { item }: any) => goToHistoryTicket(item)"
            >
              <template #item.status="{ item }">
                <span
                  class="inc-badge inc-badge--sm"
                  :class="`inc-badge--${item.status}`"
                >
                  {{ item.status }}
                </span>
              </template>
              <template #item.severity="{ item }">
                <span
                  class="inc-badge inc-badge--sm"
                  :class="`inc-badge--${item.severity}`"
                >
                  {{ item.severity }}
                </span>
              </template>
              <template #item.triggered_at="{ item }">
                <span class="inc-table__date">{{
                  formatRelativeTime(item.triggered_at)
                }}</span>
              </template>
              <template #item.message="{ item }">
                <span class="inc-table__msg">{{ item.message }}</span>
              </template>
            </v-data-table>
          </div>
        </div>

        <!-- Sidebar -->
        <div class="inc-side">
          <!-- Device card -->
          <div v-if="incident.device" class="inc-card">
            <div class="inc-card__hdr">
              <span class="mdi mdi-server inc-card__ico"></span>
              Device
            </div>
            <div class="inc-device">
              <div class="inc-device__avatar">
                <span class="mdi mdi-server"></span>
              </div>
              <div>
                <div class="inc-device__name">{{ incident.device.name }}</div>
                <div class="inc-device__ip">
                  {{ incident.device.ip_address }}
                </div>
              </div>
            </div>
            <button
              class="inc-btn inc-btn--ghost inc-btn--block"
              @click="goToDevice"
            >
              <span class="mdi mdi-arrow-top-right"></span>
              View Device
            </button>
          </div>

          <!-- Actions card -->
          <div class="inc-card inc-card--gap">
            <div class="inc-card__hdr">
              <span class="mdi mdi-lightning-bolt inc-card__ico"></span>
              Actions
            </div>
            <div class="inc-actions">
              <button
                v-if="incident.status === 'open'"
                class="inc-btn inc-btn--warn inc-btn--block"
                @click="acknowledge"
              >
                <span class="mdi mdi-eye-check-outline"></span>
                Acknowledge
              </button>
              <button
                v-if="incident.status !== 'resolved'"
                class="inc-btn inc-btn--success inc-btn--block"
                @click="resolve"
              >
                <span class="mdi mdi-check-circle-outline"></span>
                Resolve Incident
              </button>
              <div v-if="incident.status === 'resolved'" class="inc-resolved">
                <span class="mdi mdi-check-all"></span>
                Incident is resolved
              </div>
            </div>
          </div>

          <!-- Forensic link -->
          <div
            v-if="isForensicAvailable(incident.message)"
            class="inc-card inc-card--gap inc-card--forensic"
          >
            <div class="inc-card__hdr">
              <span
                class="mdi mdi-magnify-scan inc-card__ico inc-card__ico--danger"
              ></span>
              Forensic Report
            </div>
            <p class="inc-forensic__desc">
              Deep system analysis is available for this incident.
            </p>
            <button
              class="inc-btn inc-btn--danger inc-btn--block"
              @click="goToForensic"
            >
              <span class="mdi mdi-magnify-scan"></span>
              Open Analysis
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Empty state -->
    <div v-else class="inc-empty">
      <span class="mdi mdi-alert-circle-outline inc-empty__ico"></span>
      <p>Incident not found.</p>
      <button class="inc-btn inc-btn--ghost" @click="goToIncidents">
        Back to Incidents
      </button>
    </div>
  </div>
</template>

<style scoped>
.inc-show {
  padding: 24px;
}

/* Skeleton */
.inc-skeleton {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.inc-skel-row {
  display: flex;
}
.inc-skel-grid {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 20px;
}
.inc-skel-block {
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  animation: inc-pulse 1.4s ease-in-out infinite;
}
.inc-skel-block--header {
  height: 72px;
  width: 100%;
}
.inc-skel-block--main {
  height: 320px;
}
.inc-skel-block--side {
  height: 260px;
}
@keyframes inc-pulse {
  0%,
  100% {
    opacity: 0.4;
  }
  50% {
    opacity: 0.8;
  }
}

/* Header */
.inc-header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin-bottom: 28px;
}

.inc-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: pointer;
  flex-shrink: 0;
  margin-top: 4px;
  transition: all 0.15s;
  font-size: 18px;
}
.inc-back:hover {
  background: rgba(var(--v-theme-on-surface), 0.09);
  color: rgba(var(--v-theme-on-surface), 1);
}

.inc-header__body {
  flex: 1;
}
.inc-header__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 6px;
}

.inc-title {
  font-size: 1.4rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.95);
  margin: 0;
}
.inc-title__num {
  color: #7c6af7;
}

.inc-header__msg {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  margin: 0;
}

/* Badges */
.inc-badge {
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
.inc-badge--sm {
  font-size: 0.65rem;
  padding: 2px 7px;
}

.inc-badge--open {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.inc-badge--acknowledged {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.inc-badge--resolved {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}
.inc-badge--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.inc-badge--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.inc-badge--info {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}

/* Layout */
.inc-layout {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 20px;
  align-items: start;
}

/* Cards */
.inc-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 12px;
  overflow: hidden;
}
.inc-card--gap {
  margin-top: 16px;
}
.inc-card--forensic {
  border-color: rgba(248, 113, 113, 0.2);
  background: rgba(248, 113, 113, 0.03);
}

.inc-card__hdr {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 18px;
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.6);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.inc-card__ico {
  font-size: 15px;
  color: #7c6af7;
}
.inc-card__ico--danger {
  color: #f87171;
}

.inc-card__count {
  margin-left: auto;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 0.65rem;
  padding: 1px 7px;
  border-radius: 10px;
}

/* Details grid */
.inc-details {
  padding: 4px 0;
}
.inc-detail {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.04);
}
.inc-detail:last-child {
  border-bottom: none;
}
.inc-detail__label {
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.45);
  min-width: 120px;
}
.inc-detail__value {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.85);
  text-align: right;
}
.inc-detail__value--accent {
  color: #7c6af7;
  font-weight: 600;
}

/* History table */
.inc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}
.inc-table th {
  padding: 9px 14px;
  text-align: left;
  font-size: 0.7rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.4);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.inc-table__row {
  cursor: pointer;
  transition: background 0.12s;
}
.inc-table__row:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.inc-table tr td {
  padding: 9px 14px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.04);
  vertical-align: middle;
}
.inc-table tr:last-child td {
  border-bottom: none;
}
.inc-table__date {
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-size: 0.75rem;
  white-space: nowrap;
}
.inc-table__msg {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

/* Device */
.inc-device {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
}
.inc-device__avatar {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(124, 106, 247, 0.12);
  color: #7c6af7;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
}
.inc-device__name {
  font-weight: 600;
  font-size: 0.9rem;
}
.inc-device__ip {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-top: 2px;
}

/* Actions */
.inc-actions {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.inc-resolved {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 0.8rem;
  color: #34d399;
  padding: 8px 0;
}

/* Forensic desc */
.inc-forensic__desc {
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
  padding: 12px 18px 0;
  margin: 0;
}

/* Buttons */
.inc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.inc-btn--block {
  width: 100%;
}
.inc-btn--ghost {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface), 0.7);
  margin: 0 18px 16px;
  width: calc(100% - 36px);
}
.inc-btn--ghost:hover {
  background: rgba(var(--v-theme-on-surface), 0.09);
}
.inc-btn--warn {
  background: rgba(251, 191, 36, 0.12);
  border-color: rgba(251, 191, 36, 0.2);
  color: #fbbf24;
}
.inc-btn--warn:hover {
  background: rgba(251, 191, 36, 0.2);
}
.inc-btn--success {
  background: rgba(52, 211, 153, 0.12);
  border-color: rgba(52, 211, 153, 0.2);
  color: #34d399;
}
.inc-btn--success:hover {
  background: rgba(52, 211, 153, 0.2);
}
.inc-btn--danger {
  background: rgba(248, 113, 113, 0.12);
  border-color: rgba(248, 113, 113, 0.2);
  color: #f87171;
  margin: 12px 18px 16px;
  width: calc(100% - 36px);
}
.inc-btn--danger:hover {
  background: rgba(248, 113, 113, 0.2);
}

/* Empty */
.inc-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 20px;
  gap: 14px;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
.inc-empty__ico {
  font-size: 48px;
}
.inc-empty p {
  font-size: 0.9rem;
  margin: 0;
}

/* Responsive */
@media (max-width: 900px) {
  .inc-layout {
    grid-template-columns: 1fr;
  }
  .inc-skel-grid {
    grid-template-columns: 1fr;
  }
}

/* Occurrence Logs data-table */
.inc-log-table {
  background: transparent !important;
  font-size: 0.8rem;
}
.inc-log-table :deep(thead th) {
  font-size: 0.7rem !important;
  font-weight: 600 !important;
  color: rgba(var(--v-theme-on-surface), 0.4) !important;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.inc-log-table :deep(tbody td) {
  font-size: 0.8rem !important;
  vertical-align: middle;
}
.log-id-cell {
  display: flex;
  align-items: center;
  gap: 4px;
}
.log-id {
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 0.75rem;
}
.log-date {
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 0.75rem;
  white-space: nowrap;
}
.log-value {
  color: #7c6af7;
  font-weight: 600;
}
.log-msg {
  color: rgba(var(--v-theme-on-surface), 0.65);
}
</style>

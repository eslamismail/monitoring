<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";
import moment from "moment";
import { useRouter } from "vue-router";
import StatCard from "@common/StatCard.vue";
import AnomalyCauseWidget from "@features/ai/AnomalyCauseWidget.vue";
import { dashboardService } from "@api";
import { formatRelativeTime, formatShortDate } from "@utils/format";
import { useSocket } from "@composables/useSocket";
import { useSettingsStore } from "@stores/settings";
import type { Device, Incident, PaginatedResponse } from "@types";

const router = useRouter();
const settingsStore = useSettingsStore();
const { on, isConnected: checkConnection } = useSocket();

// ─── State ──────────────────────────────────────────────────────────
const liveDevices = ref<Device[]>([]);
const liveIncidents = ref<Incident[]>([]);
const lastUpdated = ref<moment.Moment>(moment());
const isConnected = ref(false);
const loading = ref(true);
const now = ref<moment.Moment>(moment()); // ticks every second

const liveStats = ref({
  active_users: 0,
  avg_cpu: 0,
  avg_memory: 0,
  avg_disk: 0,
});
const statsHistory = ref({
  cpu: [] as number[],
  memory: [] as number[],
  disk: [] as number[],
  active_users: [] as number[],
});
const MAX_HISTORY = 30;
const dataRange = ref({
  start: null as string | null,
  end: null as string | null,
});

// Flash maps — animate cells that just changed
const flashedDevices = ref<Record<number, boolean>>({});
const flashedIncidents = ref<Record<number, boolean>>({});
const flashedStats = ref({
  cpu: false,
  memory: false,
  disk: false,
  active_users: false,
});

let clockTimer: ReturnType<typeof setInterval> | null = null;

// ─── Live clock ───────────────────────────────────────────────────
const currentTime = computed(() => now.value.format("HH:mm:ss"));
const secondsAgo = computed(() => {
  const diff = now.value.diff(lastUpdated.value, "seconds");
  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;
  return `${Math.floor(diff / 60)}m ago`;
});

// ─── Computed Metrics ─────────────────────────────────────────────
const totalDevices = computed(() => liveDevices.value.length);
const onlineDevices = computed(
  () => liveDevices.value.filter((d) => d.status === "online").length,
);
const offlineDevices = computed(
  () => liveDevices.value.filter((d) => d.status === "offline").length,
);
const warningDevices = computed(
  () =>
    liveDevices.value.filter(
      (d) => d.status === "warning" || d.status === "critical",
    ).length,
);

const incidentCounts = computed(() => {
  const c = { info: 0, warning: 0, critical: 0 };
  liveIncidents.value.forEach((inc) => {
    if (c[inc.severity as keyof typeof c] !== undefined)
      c[inc.severity as keyof typeof c]++;
  });
  return c;
});

const healthScore = computed(() => {
  const total = totalDevices.value;
  if (total === 0) return 100;
  const bad = offlineDevices.value + warningDevices.value;
  return Math.round(((total - bad) / total) * 100);
});

const formattedDataRange = computed(() => {
  if (!dataRange.value.start || !dataRange.value.end) return null;
  return `${formatShortDate(dataRange.value.start)} – ${formatShortDate(dataRange.value.end)}`;
});

// ─── Per-device live metric helpers ──────────────────────────────
const getDeviceMetric = (device: any, type: string): number | null => {
  const metrics = device.latest_metrics || device.metrics;
  if (!metrics) return null;
  const m = metrics.find((x: any) => x.metric_type === type);
  return m ? Math.round(Number(m.value)) : null;
};

const getMetricColor = (val: number | null, type: string): string => {
  if (val === null) return "rgba(var(--v-theme-on-surface), 0.15)";
  if (type === "cpu" || type === "memory") {
    if (val >= 90) return "#f87171";
    if (val >= 70) return "#fbbf24";
    return "#34d399";
  }
  if (type === "disk") {
    if (val >= 90) return "#f87171";
    if (val >= 80) return "#fbbf24";
    return "#60a5fa";
  }
  return "#60a5fa";
};

// ─── Flash helpers ────────────────────────────────────────────────
const flashDevice = (id: number) => {
  flashedDevices.value[id] = true;
  setTimeout(() => {
    delete flashedDevices.value[id];
  }, 1500);
};
const flashIncident = (id: number) => {
  flashedIncidents.value[id] = true;
  setTimeout(() => {
    delete flashedIncidents.value[id];
  }, 2000);
};
const flashStat = (key: "cpu" | "memory" | "disk" | "active_users") => {
  flashedStats.value[key] = true;
  setTimeout(() => {
    flashedStats.value[key] = false;
  }, 800);
};

// ─── Data Fetching ────────────────────────────────────────────────
const fetchData = async () => {
  try {
    const [statsEnvelope, devicesEnvelope, incidentsEnvelope, chartEnvelope] =
      await Promise.all([
        dashboardService.getStats(),
        dashboardService.getDevices(),
        dashboardService.getActiveIncidents(),
        dashboardService.getChartData(),
      ]);

    const statsRes = (statsEnvelope as any)?.data ?? statsEnvelope;
    const devicesRes = (devicesEnvelope as any)?.data ?? devicesEnvelope;
    const incidentsRes = (incidentsEnvelope as any)?.data ?? incidentsEnvelope;
    const chartRes = (chartEnvelope as any)?.data ?? chartEnvelope;

    liveStats.value.avg_cpu = Math.round(statsRes.cpu || 0);
    liveStats.value.avg_memory = Math.round(statsRes.memory || 0);
    liveStats.value.avg_disk = Math.round(statsRes.disk || 0);
    liveStats.value.active_users = Math.round(statsRes.active_users || 0);
    if (statsRes.data_range) dataRange.value = statsRes.data_range;

    const history = {
      cpu: [] as number[],
      memory: [] as number[],
      disk: [] as number[],
      active_users: [] as number[],
    };
    chartRes.forEach((row: any) => {
      if (history[row.metric_type as keyof typeof history])
        history[row.metric_type as keyof typeof history].push(
          Number(row.avg_value),
        );
    });
    statsHistory.value = {
      cpu: history.cpu.slice(-MAX_HISTORY),
      memory: history.memory.slice(-MAX_HISTORY),
      disk: history.disk.slice(-MAX_HISTORY),
      active_users: history.active_users.slice(-MAX_HISTORY),
    };

    liveDevices.value = devicesRes.map((item: any) =>
      item.device
        ? {
            ...item.device,
            latest_metrics: item.latest_metrics,
            uptime: item.latest_metrics?.find(
              (m: any) => m.metric_type === "uptime",
            ),
          }
        : item,
    );

    liveIncidents.value =
      (incidentsRes as PaginatedResponse<Incident>).data || incidentsRes;
    lastUpdated.value = moment();
  } catch (err) {
  } finally {
    loading.value = false;
  }
};

// ─── WebSocket Handlers ───────────────────────────────────────────
const onConnect = () => (isConnected.value = true);
const onDisconnect = () => (isConnected.value = false);

const onDashboardUpdated = (event: any) => {
  lastUpdated.value = moment();

  if (event.refresh) {
    fetchData();
    return;
  }

  if (event.global_stats) {
    const h = { ...statsHistory.value };
    if (event.global_stats.cpu !== undefined) {
      const v = Math.round(event.global_stats.cpu);
      if (v !== liveStats.value.avg_cpu) {
        liveStats.value.avg_cpu = v;
        h.cpu = [...h.cpu, v].slice(-MAX_HISTORY);
        flashStat("cpu");
      }
    }
    if (event.global_stats.memory !== undefined) {
      const v = Math.round(event.global_stats.memory);
      if (v !== liveStats.value.avg_memory) {
        liveStats.value.avg_memory = v;
        h.memory = [...h.memory, v].slice(-MAX_HISTORY);
        flashStat("memory");
      }
    }
    if (event.global_stats.disk !== undefined) {
      const v = Math.round(event.global_stats.disk);
      if (v !== liveStats.value.avg_disk) {
        liveStats.value.avg_disk = v;
        h.disk = [...h.disk, v].slice(-MAX_HISTORY);
        flashStat("disk");
      }
    }
    if (event.global_stats.active_users !== undefined) {
      const v = Math.round(event.global_stats.active_users);
      if (v !== liveStats.value.active_users) {
        liveStats.value.active_users = v;
        h.active_users = [...h.active_users, v].slice(-MAX_HISTORY);
        flashStat("active_users");
      }
    }
    statsHistory.value = h;
  }

  if (event.devices && Array.isArray(event.devices)) {
    // Detect changed devices
    event.devices.forEach((updated: any) => {
      const existing = liveDevices.value.find((d) => d.id === updated.id);
      if (existing && existing.status !== updated.status)
        flashDevice(updated.id);
    });
    liveDevices.value = event.devices;
  } else if (event.device_id) {
    const idx = liveDevices.value.findIndex((d) => d.id === event.device_id);
    if (idx !== -1) {
      flashDevice(event.device_id);
      liveDevices.value[idx] = {
        ...liveDevices.value[idx],
        status: event.status,
        ...(event.uptime ? { uptime: event.uptime } : {}),
      };
    }
  }

  if (event.incidents && Array.isArray(event.incidents)) {
    liveIncidents.value = event.incidents;
  }
};

const onAlertTriggered = (event: any) => {
  // Deduplicate: check if this incident is already in our list
  if (liveIncidents.value.some((inc) => inc.id === event.incident_id)) return;

  const newInc: any = {
    id: event.incident_id,
    device_name: event.device_name,
    message: event.message,
    severity: event.severity,
    triggered_at: event.updated_at,
    status: "open",
  };
  liveIncidents.value.unshift(newInc as Incident);
  flashIncident(event.incident_id);
  lastUpdated.value = moment();
};

const onIncidentUpdated = (event: any) => {
  const idx = liveIncidents.value.findIndex(
    (inc) => inc.id === event.incident_id,
  );
  if (idx !== -1) {
    if (event.status === "resolved") liveIncidents.value.splice(idx, 1);
    else {
      liveIncidents.value[idx] = {
        ...liveIncidents.value[idx],
        status: event.status,
      };
      flashIncident(event.incident_id);
    }
  } else if (event.status === "open") fetchData();
  lastUpdated.value = moment();
};

const onMetricsUpdated = (event: any) => {
  if (event.device_id) {
    const idx = liveDevices.value.findIndex((d) => d.id === event.device_id);
    if (idx !== -1) {
      flashDevice(event.device_id);
      liveDevices.value[idx] = {
        ...liveDevices.value[idx],
        status: event.status,
      };
    }
  }
};

// ─── Lifecycle ────────────────────────────────────────────────────
onMounted(() => {
  fetchData();

  // Clock: tick every second
  clockTimer = setInterval(() => {
    now.value = moment();
  }, 1000);

  on("connect", onConnect);
  on("disconnect", onDisconnect);
  on("dashboard.updated", onDashboardUpdated);
  on("alert.triggered", onAlertTriggered);
  on("incident.updated", onIncidentUpdated);
  on("metrics.updated", onMetricsUpdated);

  if (checkConnection()) onConnect();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
});
</script>

<template>
  <div class="dash" :class="`dash--${settingsStore.displayDensity}`">
    <!-- ═══════════════ Header ═══════════════════════════════════════ -->
    <header class="dash__header">
      <div class="dash__header-left">
        <h1 class="dash__title">Infrastructure Overview</h1>
        <p class="dash__subtitle">Real-time monitoring · WebSocket live feed</p>
      </div>
      <div class="dash__header-right">
        <!-- Connection + clock -->
        <div class="dash__status-group">
          <div
            class="dash__live-badge"
            :class="{ 'dash__live-badge--on': isConnected }"
          >
            <span class="dash__live-dot"></span>
            <span>{{ isConnected ? "LIVE" : "OFFLINE" }}</span>
          </div>
          <div class="dash__clock">{{ currentTime }}</div>
          <div class="dash__sync-info">
            <v-icon size="11" class="mr-1">mdi-sync</v-icon>
            {{ secondsAgo }}
          </div>
        </div>

        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          rounded="lg"
          elevation="0"
          size="small"
          @click="router.push({ name: 'devices.create' })"
        >
          Add Device
        </v-btn>
      </div>
    </header>

    <!-- ═══════════════ Top KPI Strip ════════════════════════════════ -->
    <div class="dash__kpi-strip">
      <!-- Health score -->
      <div class="kpi-tile kpi-tile--health">
        <div class="kpi-tile__arc">
          <svg viewBox="0 0 36 36" class="kpi-arc-svg">
            <circle
              cx="18"
              cy="18"
              r="15.9"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              stroke-width="2.5"
            />
            <circle
              cx="18"
              cy="18"
              r="15.9"
              fill="none"
              :stroke="
                healthScore >= 90
                  ? '#34d399'
                  : healthScore >= 70
                    ? '#fbbf24'
                    : '#f87171'
              "
              stroke-width="2.5"
              stroke-dasharray="100"
              :stroke-dashoffset="100 - healthScore"
              stroke-linecap="round"
              transform="rotate(-90 18 18)"
              style="
                transition:
                  stroke-dashoffset 1s ease,
                  stroke 0.5s;
              "
            />
          </svg>
          <span class="kpi-arc-val">{{ healthScore }}</span>
        </div>
        <div class="kpi-tile__info">
          <span class="kpi-tile__label">Cluster Health</span>
          <span class="kpi-tile__sub"
            >{{ onlineDevices }} / {{ totalDevices }} online</span
          >
        </div>
      </div>

      <!-- CPU -->
      <div class="kpi-tile" :class="{ 'kpi-tile--flash': flashedStats.cpu }">
        <div class="kpi-tile__icon kpi-tile__icon--primary">
          <v-icon size="16" color="primary">mdi-cpu-64-bit</v-icon>
        </div>
        <div class="kpi-tile__info">
          <span class="kpi-tile__label">Avg CPU</span>
          <div class="kpi-tile__val-row">
            <span
              class="kpi-tile__val"
              :style="{ color: getMetricColor(liveStats.avg_cpu, 'cpu') }"
            >
              {{ loading ? "—" : liveStats.avg_cpu }}
            </span>
            <span class="kpi-tile__unit">%</span>
          </div>
        </div>
        <div class="kpi-tile__bar">
          <div
            class="kpi-tile__bar-fill"
            :style="{
              width: liveStats.avg_cpu + '%',
              background: getMetricColor(liveStats.avg_cpu, 'cpu'),
            }"
          ></div>
        </div>
      </div>

      <!-- Memory -->
      <div class="kpi-tile" :class="{ 'kpi-tile--flash': flashedStats.memory }">
        <div class="kpi-tile__icon kpi-tile__icon--info">
          <v-icon size="16" color="info">mdi-memory</v-icon>
        </div>
        <div class="kpi-tile__info">
          <span class="kpi-tile__label">Avg RAM</span>
          <div class="kpi-tile__val-row">
            <span
              class="kpi-tile__val"
              :style="{ color: getMetricColor(liveStats.avg_memory, 'memory') }"
            >
              {{ loading ? "—" : liveStats.avg_memory }}
            </span>
            <span class="kpi-tile__unit">%</span>
          </div>
        </div>
        <div class="kpi-tile__bar">
          <div
            class="kpi-tile__bar-fill"
            :style="{
              width: liveStats.avg_memory + '%',
              background: getMetricColor(liveStats.avg_memory, 'memory'),
            }"
          ></div>
        </div>
      </div>

      <!-- Disk -->
      <div class="kpi-tile" :class="{ 'kpi-tile--flash': flashedStats.disk }">
        <div class="kpi-tile__icon kpi-tile__icon--warning">
          <v-icon size="16" color="warning">mdi-database-outline</v-icon>
        </div>
        <div class="kpi-tile__info">
          <span class="kpi-tile__label">Avg Disk</span>
          <div class="kpi-tile__val-row">
            <span
              class="kpi-tile__val"
              :style="{ color: getMetricColor(liveStats.avg_disk, 'disk') }"
            >
              {{ loading ? "—" : liveStats.avg_disk }}
            </span>
            <span class="kpi-tile__unit">%</span>
          </div>
        </div>
        <div class="kpi-tile__bar">
          <div
            class="kpi-tile__bar-fill"
            :style="{
              width: liveStats.avg_disk + '%',
              background: getMetricColor(liveStats.avg_disk, 'disk'),
            }"
          ></div>
        </div>
      </div>

      <!-- Incidents -->
      <div class="kpi-tile kpi-tile--incidents">
        <div class="kpi-tile__inc-row">
          <div class="kpi-tile__inc-item">
            <span class="kpi-tile__inc-val" style="color: #f87171">{{
              loading ? "—" : incidentCounts.critical
            }}</span>
            <span class="kpi-tile__inc-label">Critical</span>
          </div>
          <div class="kpi-tile__inc-divider"></div>
          <div class="kpi-tile__inc-item">
            <span class="kpi-tile__inc-val" style="color: #fbbf24">{{
              loading ? "—" : incidentCounts.warning
            }}</span>
            <span class="kpi-tile__inc-label">Warning</span>
          </div>
          <div class="kpi-tile__inc-divider"></div>
          <div class="kpi-tile__inc-item">
            <span class="kpi-tile__inc-val" style="color: #60a5fa">{{
              loading ? "—" : incidentCounts.info
            }}</span>
            <span class="kpi-tile__inc-label">Info</span>
          </div>
        </div>
        <div class="kpi-tile__inc-footer">
          <v-icon size="11" class="mr-1" color="primary"
            >mdi-alert-circle-outline</v-icon
          >
          Active Incidents
        </div>
      </div>
    </div>

    <!-- ═══════════════ Main Grid ═════════════════════════════════════ -->
    <div class="dash__grid">
      <!-- ── Left: Performance Trend + Device table ─────────────────── -->
      <div class="dash__col-main">
        <!-- Performance Trend -->
        <div class="dash__section">
          <div class="dash__section-head">
            <span class="dash__section-title">
              <v-icon size="14" class="mr-1">mdi-chart-line</v-icon>
              Performance Trend
            </span>
            <span v-if="formattedDataRange" class="dash__range-tag">{{
              formattedDataRange
            }}</span>
          </div>

          <v-row class="ma-0">
            <v-col cols="12" sm="6" md="3" class="pa-2">
              <StatCard
                label="Users"
                :value="liveStats.active_users"
                suffix="%"
                icon="mdi-account-group-outline"
                color="primary"
                :sparkline-data="statsHistory.active_users"
                :loading="loading"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3" class="pa-2">
              <StatCard
                label="Global CPU"
                :value="liveStats.avg_cpu"
                suffix="%"
                icon="mdi-cpu-64-bit"
                color="primary"
                :sparkline-data="statsHistory.cpu"
                :loading="loading"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3" class="pa-2">
              <StatCard
                label="Global RAM"
                :value="liveStats.avg_memory"
                suffix="%"
                icon="mdi-memory"
                color="info"
                :sparkline-data="statsHistory.memory"
                :loading="loading"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3" class="pa-2">
              <StatCard
                label="Storage"
                :value="liveStats.avg_disk"
                suffix="%"
                icon="mdi-database-outline"
                color="warning"
                :sparkline-data="statsHistory.disk"
                :loading="loading"
              />
            </v-col>
          </v-row>
        </div>

        <!-- Device feed -->
        <div class="dash__section mt-5">
          <div class="dash__section-head">
            <span class="dash__section-title">
              Device Feed
              <span v-if="!loading" class="dash__live-count">{{
                liveDevices.length
              }}</span>
            </span>
            <v-btn
              variant="text"
              size="small"
              color="primary"
              class="dash__view-all-btn"
              @click="router.push({ name: 'devices.index' })"
            >
              All devices
              <v-icon size="13" class="ml-1">mdi-arrow-right</v-icon>
            </v-btn>
          </div>

          <!-- Loading -->
          <div v-if="loading" class="dash__device-list">
            <div
              v-for="n in 5"
              :key="n"
              class="dash__device-row dash__device-row--skeleton"
            >
              <v-skeleton-loader
                type="list-item-two-line"
                class="bg-transparent w-100"
              />
            </div>
          </div>

          <!-- Live device rows -->
          <TransitionGroup
            v-else
            name="device-list"
            tag="div"
            class="dash__device-list"
          >
            <div
              v-for="device in liveDevices.slice(0, 8)"
              :key="device.id"
              class="dash__device-row"
              :class="{ 'dash__device-row--flash': flashedDevices[device.id] }"
              @click="
                router.push({ name: 'devices.show', params: { id: device.id } })
              "
            >
              <!-- Status dot -->
              <div
                class="dash__dev-dot"
                :class="`dash__dev-dot--${device.status}`"
              ></div>

              <!-- Name & IP -->
              <div class="dash__dev-info">
                <span class="dash__dev-name">{{ device.name }}</span>
                <span class="dash__dev-ip">{{ device.ip_address }}</span>
              </div>

              <!-- Live CPU bar -->
              <div
                class="dash__dev-metric d-none d-sm-flex"
                v-if="getDeviceMetric(device, 'cpu') !== null"
              >
                <span class="dash__dev-metric-label">CPU</span>
                <div class="dash__dev-bar-wrap">
                  <div
                    class="dash__dev-bar-fill"
                    :style="{
                      width: getDeviceMetric(device, 'cpu') + '%',
                      background: getMetricColor(
                        getDeviceMetric(device, 'cpu'),
                        'cpu',
                      ),
                    }"
                  ></div>
                </div>
                <span
                  class="dash__dev-metric-val"
                  :style="{
                    color: getMetricColor(
                      getDeviceMetric(device, 'cpu'),
                      'cpu',
                    ),
                  }"
                >
                  {{ getDeviceMetric(device, "cpu") }}%
                </span>
              </div>

              <!-- Live RAM bar -->
              <div
                class="dash__dev-metric d-none d-md-flex"
                v-if="getDeviceMetric(device, 'memory') !== null"
              >
                <span class="dash__dev-metric-label">RAM</span>
                <div class="dash__dev-bar-wrap">
                  <div
                    class="dash__dev-bar-fill"
                    :style="{
                      width: getDeviceMetric(device, 'memory') + '%',
                      background: getMetricColor(
                        getDeviceMetric(device, 'memory'),
                        'memory',
                      ),
                    }"
                  ></div>
                </div>
                <span
                  class="dash__dev-metric-val"
                  :style="{
                    color: getMetricColor(
                      getDeviceMetric(device, 'memory'),
                      'memory',
                    ),
                  }"
                >
                  {{ getDeviceMetric(device, "memory") }}%
                </span>
              </div>

              <!-- Status badge -->
              <div
                class="dash__dev-badge"
                :class="`dash__dev-badge--${device.status}`"
              >
                {{ device.status }}
              </div>
            </div>
          </TransitionGroup>

          <div v-if="!loading && liveDevices.length === 0" class="dash__empty">
            <v-icon size="32" color="medium-emphasis">mdi-server-off</v-icon>
            <p>No devices configured</p>
          </div>
        </div>
      </div>

      <!-- ── Right: Anomaly widget + Incidents ─────────────────────── -->
      <div class="dash__col-side">
        <AnomalyCauseWidget
          :devices="liveDevices"
          :loading="loading"
          class="mb-5"
        />

        <!-- Incident feed -->
        <div class="dash__section dash__incident-panel">
          <div class="dash__section-head">
            <div class="d-flex align-center gap-2">
              <span class="dash__section-title">Incident Feed</span>
              <span
                v-if="liveIncidents.length > 0"
                class="dash__inc-count-badge"
              >
                {{ liveIncidents.length }}
              </span>
            </div>
            <v-btn
              variant="text"
              size="small"
              color="primary"
              class="dash__view-all-btn"
              @click="router.push({ name: 'incidents.index' })"
              >View All</v-btn
            >
          </div>

          <!-- Loading -->
          <div v-if="loading">
            <v-skeleton-loader
              v-for="n in 4"
              :key="n"
              type="list-item-two-line"
              class="bg-transparent mb-2"
            />
          </div>

          <!-- Live incidents -->
          <TransitionGroup
            v-else-if="liveIncidents.length > 0"
            name="incident-list"
            tag="div"
            class="dash__inc-list"
          >
            <div
              v-for="incident in liveIncidents.slice(0, 6)"
              :key="incident.id"
              class="dash__inc-item"
              :class="[
                `dash__inc-item--${incident.severity}`,
                { 'dash__inc-item--flash': flashedIncidents[incident.id] },
              ]"
              @click="
                router.push({
                  name: 'incidents.show',
                  params: { id: incident.id },
                })
              "
            >
              <div class="dash__inc-bar"></div>
              <div class="dash__inc-content">
                <div class="dash__inc-top">
                  <span class="dash__inc-sev-icon">
                    <v-icon size="13">{{
                      incident.severity === "critical"
                        ? "mdi-alert-octagon"
                        : incident.severity === "warning"
                          ? "mdi-alert"
                          : "mdi-information"
                    }}</v-icon>
                  </span>
                  <span class="dash__inc-device">{{
                    incident.device_name
                  }}</span>
                  <span class="dash__inc-time">{{
                    formatRelativeTime(incident.triggered_at)
                  }}</span>
                </div>
                <p class="dash__inc-msg">{{ incident.message }}</p>
                <div class="dash__inc-status-row">
                  <span
                    class="dash__inc-status"
                    :class="`dash__inc-status--${incident.status}`"
                  >
                    {{ incident.status }}
                  </span>
                </div>
              </div>
            </div>
          </TransitionGroup>

          <!-- All clear -->
          <div v-else class="dash__all-clear">
            <div class="dash__all-clear-ring">
              <v-icon size="26" color="success">mdi-shield-check</v-icon>
            </div>
            <p class="dash__all-clear-title">All Clear</p>
            <p class="dash__all-clear-sub">No active incidents</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ═══ Container ═════════════════════════════════════════════ */
.dash {
  color: rgba(var(--v-theme-on-background), 0.87);
  display: flex;
  flex-direction: column;
  gap: 24px;
  animation: fade-in 0.6s ease-out;
}

@keyframes fade-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ═══ Header ════════════════════════════════════════════════ */
.dash__header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 20px;
  padding-bottom: 8px;
}

.dash__title {
  font-size: 2rem;
  font-weight: 900;
  letter-spacing: -0.04em;
  margin-bottom: 4px;
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-on-background), 1) 0%,
    rgba(var(--v-theme-on-background), 0.7) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.dash__subtitle {
  font-size: 0.85rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-background), 0.4);
  display: flex;
  align-items: center;
  gap: 10px;
}

.dash__header-right {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.dash__status-group {
  display: flex;
  align-items: center;
  gap: 14px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 14px;
  padding: 8px 18px;
  box-shadow: 0 4px 12px -4px rgba(0, 0, 0, 0.1);
}

.dash__live-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.dash__live-badge--on {
  color: #10b981;
}

.dash__live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.2);
  position: relative;
}

.dash__live-badge--on .dash__live-dot::after {
  content: "";
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  background: inherit;
  opacity: 0.4;
  animation: live-ping 1.5s infinite;
}

@keyframes live-ping {
  0% {
    transform: scale(1);
    opacity: 0.8;
  }
  100% {
    transform: scale(2.5);
    opacity: 0;
  }
}

.dash__clock {
  font-size: 0.95rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-family: "JetBrains Mono", "Inter", monospace;
}

.dash__sync-info {
  display: flex;
  align-items: center;
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-weight: 600;
}

/* ═══ KPI Strip ═════════════════════════════════════════════ */
.dash__kpi-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.kpi-tile {
  background: rgba(var(--v-theme-on-surface), 0.03);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 20px;
  padding: 20px 24px;
  display: flex;
  align-items: center;
  gap: 16px;
  position: relative;
  overflow: hidden;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 4px 20px -8px rgba(0, 0, 0, 0.1);
}

.kpi-tile:hover {
  transform: translateY(-4px);
  border-color: rgba(var(--v-theme-on-surface), 0.15);
  box-shadow: 0 12px 24px -10px rgba(0, 0, 0, 0.15);
}

.kpi-tile--flash {
  animation: kpi-flash 1s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes kpi-flash {
  0% {
    background: rgba(var(--v-theme-primary), 0.15);
    border-color: rgba(var(--v-theme-primary), 0.4);
  }
  100% {
    background: rgba(var(--v-theme-on-surface), 0.03);
    border-color: rgba(var(--v-theme-on-surface), 0.08);
  }
}

.kpi-tile__arc {
  position: relative;
  width: 52px;
  height: 52px;
  flex-shrink: 0;
}

.kpi-arc-svg {
  width: 52px;
  height: 52px;
}

.kpi-arc-val {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.9rem;
  font-weight: 900;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.kpi-tile__icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.kpi-tile__info {
  flex: 1;
  min-width: 0;
}

.kpi-tile__label {
  display: block;
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 6px;
}

.kpi-tile__val {
  font-size: 1.75rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  font-family: "Outfit", sans-serif;
}

.kpi-tile__bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

/* Incident KPI Tile */
.kpi-tile--incidents {
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
}

.kpi-tile__inc-row {
  display: flex;
  justify-content: space-around;
  padding: 4px 0;
}

.kpi-tile__inc-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.kpi-tile__inc-val {
  font-size: 1.6rem;
  font-weight: 900;
}
.kpi-tile__inc-label {
  font-size: 0.6rem;
  font-weight: 700;
  opacity: 0.5;
}

.kpi-tile__inc-footer {
  font-size: 0.65rem;
  font-weight: 800;
  text-align: center;
  padding-top: 4px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ═══ Main Grid ══════════════════════════════════════════════ */
.dash__grid {
  display: grid;
  grid-template-columns: 1fr 400px;
  gap: 24px;
}

@media (max-width: 1280px) {
  .dash__grid {
    grid-template-columns: 1fr;
  }
}

/* ═══ Sections ═══════════════════════════════════════════════ */
.dash__section {
  background: rgba(var(--v-theme-on-surface), 0.02);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 24px;
  padding: 24px;
  box-shadow: 0 8px 32px -12px rgba(0, 0, 0, 0.15);
  margin-bottom: 24px;
}

.dash__section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.dash__section-title {
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.15em;
  color: rgba(var(--v-theme-on-surface), 0.3);
  display: flex;
  align-items: center;
  gap: 8px;
}

.dash__live-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  font-family: monospace;
  font-size: 0.7rem;
  border-radius: 10px;
  margin-left: 4px;
}

.dash__range-tag {
  font-size: 0.7rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.4);
  background: rgba(var(--v-theme-on-surface), 0.05);
  padding: 4px 10px;
  border-radius: 8px;
}

/* ═══ Device Row ═════════════════════════════════════════════ */
.dash__device-row {
  display: grid;
  grid-template-columns: 14px 1fr 160px 160px 100px;
  align-items: center;
  gap: 20px;
  padding: 16px 20px;
  border-radius: 18px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  margin-bottom: 8px;
  border: 1px solid transparent;
  cursor: pointer;
  background: rgba(var(--v-theme-on-surface), 0.015);
}

@media (max-width: 960px) {
  .dash__device-row {
    grid-template-columns: 14px 1fr auto;
  }
}

.dash__device-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  transform: translateX(6px) scale(1.005);
  border-color: rgba(var(--v-theme-on-surface), 0.1);
  box-shadow: 0 4px 12px -2px rgba(0, 0, 0, 0.05);
}

.dash__device-row--flash {
  animation: row-flash 1s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes row-flash {
  0% {
    background: rgba(var(--v-theme-primary), 0.1);
  }
  100% {
    background: rgba(var(--v-theme-on-surface), 0.015);
  }
}

.dash__dev-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.15);
}

.dash__dev-dot--online {
  background: #10b981;
  box-shadow: 0 0 12px rgba(16, 185, 129, 0.4);
}

.dash__dev-dot--warning {
  background: #fbbf24;
  box-shadow: 0 0 12px rgba(251, 191, 36, 0.4);
}
.dash__dev-dot--critical {
  background: #ef4444;
  box-shadow: 0 0 12px rgba(239, 68, 68, 0.4);
}

.dash__dev-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dash__dev-name {
  font-size: 0.95rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.dash__dev-ip {
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.dash__dev-metric {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dash__dev-metric-label {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.2);
  letter-spacing: 0.05em;
}

.dash__dev-bar-wrap {
  height: 6px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 4px;
  overflow: hidden;
}

.dash__dev-bar-fill {
  height: 100%;
  border-radius: inherit;
  transition: width 0.8s cubic-bezier(0.4, 0, 0.2, 1);
}

.dash__dev-metric-val {
  font-size: 0.8rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.dash__dev-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 4px 12px;
  border-radius: 10px;
  text-align: center;
  white-space: nowrap;
}

.dash__dev-badge--online {
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
}
.dash__dev-badge--warning {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.dash__dev-badge--critical {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}
.dash__dev-badge--offline {
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ═══ Incident Item ══════════════════════════════════════════ */
.dash__inc-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dash__inc-item {
  position: relative;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border-radius: 20px;
  padding: 16px 18px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  border: 1px solid transparent;
}

.dash__inc-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  transform: translateY(-2px) scale(1.02);
  border-color: rgba(var(--v-theme-on-surface), 0.1);
}

.dash__inc-item--critical {
  background: rgba(239, 68, 68, 0.03);
}
.dash__inc-item--warning {
  background: rgba(251, 191, 36, 0.03);
}

.dash__inc-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.dash__inc-sev-icon {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.dash__inc-item--critical .dash__inc-sev-icon {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}
.dash__inc-item--warning .dash__inc-sev-icon {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.dash__inc-item--info .dash__inc-sev-icon {
  background: rgba(59, 130, 246, 0.1);
  color: #3b82f6;
}

.dash__inc-device {
  font-size: 0.85rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.8);
}

.dash__inc-time {
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
  margin-left: auto;
}

.dash__inc-msg {
  font-size: 0.85rem;
  font-weight: 500;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.6);
  margin-bottom: 12px;
}

.dash__inc-status-row {
  display: flex;
  justify-content: flex-end;
}

.dash__inc-status {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ═══ Density Overrides ═══════════════════════════════════════ */

/* Standard Density Adjustments */
.dash--standard .dash__kpi-strip {
  gap: 12px;
}
.dash--standard .dash__section {
  padding: 20px;
}

/* Compact Density Adjustments */
.dash--compact {
  gap: 16px;
}
.dash--compact .dash__header {
  gap: 12px;
}
.dash--compact .dash__title {
  font-size: 1.5rem;
}
.dash--compact .dash__kpi-strip {
  gap: 10px;
}
.dash--compact .kpi-tile {
  padding: 12px 18px;
  border-radius: 16px;
}
.dash--compact .kpi-tile__val {
  font-size: 1.4rem;
}
.dash--compact .dash__section {
  padding: 16px;
  border-radius: 20px;
}
.dash--compact .dash__device-row {
  padding: 10px 16px;
  gap: 12px;
  border-radius: 14px;
}
</style>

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

const liveStats = ref({ avg_cpu: 0, avg_memory: 0, avg_disk: 0 });
const statsHistory = ref({
  cpu: [] as number[],
  memory: [] as number[],
  disk: [] as number[],
});
const MAX_HISTORY = 30;
const dataRange = ref({
  start: null as string | null,
  end: null as string | null,
});

// Flash maps — animate cells that just changed
const flashedDevices = ref<Record<number, boolean>>({});
const flashedIncidents = ref<Record<number, boolean>>({});
const flashedStats = ref({ cpu: false, memory: false, disk: false });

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
const flashStat = (key: "cpu" | "memory" | "disk") => {
  flashedStats.value[key] = true;
  setTimeout(() => {
    flashedStats.value[key] = false;
  }, 800);
};

// ─── Data Fetching ────────────────────────────────────────────────
const fetchData = async () => {
  try {
    const [statsRes, devicesRes, incidentsRes, chartRes] = await Promise.all([
      dashboardService.getStats(),
      dashboardService.getDevices(),
      dashboardService.getActiveIncidents(),
      dashboardService.getChartData(),
    ]);

    liveStats.value.avg_cpu = Math.round(statsRes.cpu || 0);
    liveStats.value.avg_memory = Math.round(statsRes.memory || 0);
    liveStats.value.avg_disk = Math.round(statsRes.disk || 0);
    if (statsRes.data_range) dataRange.value = statsRes.data_range;

    const history = {
      cpu: [] as number[],
      memory: [] as number[],
      disk: [] as number[],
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
      <!-- ── Left: Sparkline cards + Device table ─────────────────── -->
      <div class="dash__col-main">
        <!-- Sparkline metric cards -->
        <div class="dash__section">
          <div class="dash__section-head">
            <span class="dash__section-title">Performance Trend</span>
            <span v-if="formattedDataRange" class="dash__range-tag">{{
              formattedDataRange
            }}</span>
          </div>
          <v-row>
            <v-col cols="12" md="4">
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
            <v-col cols="12" md="4">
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
            <v-col cols="12" md="4">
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
  gap: 20px;
}

/* ═══ Header ════════════════════════════════════════════════ */
.dash__header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 16px;
}

.dash__title {
  font-size: 1.55rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  margin-bottom: 3px;
  color: rgba(var(--v-theme-on-background), 0.95);
}

.dash__subtitle {
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-background), 0.35);
  display: flex;
  align-items: center;
  gap: 8px;
}

.dash__header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

@media (max-width: 600px) {
  .dash__header {
    flex-direction: column;
    align-items: stretch;
    gap: 20px;
  }
  .dash__header-right {
    justify-content: space-between;
  }
  .dash__status-group {
    flex: 1;
    justify-content: center;
  }
}

.dash__status-group {
  display: flex;
  align-items: center;
  gap: 10px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 10px;
  padding: 6px 14px;
}

.dash__live-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.dash__live-badge--on {
  color: #34d399;
}

.dash__live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.2);
}

.dash__live-badge--on .dash__live-dot {
  background: #34d399;
  box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.4);
  animation: live-ping 1.5s infinite;
}

@keyframes live-ping {
  0% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.5);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(52, 211, 153, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
  }
}

.dash__clock {
  font-size: 0.85rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-family: "Inter", monospace;
}

.dash__sync-info {
  display: flex;
  align-items: center;
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-weight: 500;
}

/* ═══ KPI Strip ═════════════════════════════════════════════ */
.dash__kpi-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.kpi-tile {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  padding: 16px 18px;
  display: flex;
  align-items: center;
  gap: 14px;
  position: relative;
  overflow: hidden;
  transition: border-color 0.2s;
}

.kpi-tile--flash {
  animation: kpi-flash 0.8s ease;
}

@keyframes kpi-flash {
  0% {
    background: rgba(var(--v-theme-primary), 0.12);
    border-color: rgba(var(--v-theme-primary), 0.35);
  }
  100% {
    background: rgba(var(--v-theme-on-surface), 0.025);
    border-color: rgba(var(--v-theme-on-surface), 0.07);
  }
}

/* Health tile */
.kpi-tile--health {
  border-color: rgba(var(--v-theme-success), 0.15);
}

.kpi-tile__arc {
  position: relative;
  width: 48px;
  height: 48px;
  flex-shrink: 0;
}

.kpi-arc-svg {
  width: 48px;
  height: 48px;
}

.kpi-arc-val {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-variant-numeric: tabular-nums;
}

.kpi-tile__icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.kpi-tile__icon--primary {
  background: rgba(var(--v-theme-primary), 0.12);
}
.kpi-tile__icon--info {
  background: rgba(var(--v-theme-info), 0.12);
}
.kpi-tile__icon--warning {
  background: rgba(var(--v-theme-warning), 0.12);
}
.kpi-tile__icon--success {
  background: rgba(var(--v-theme-success), 0.12);
}

.kpi-tile__info {
  flex: 1;
  min-width: 0;
}

.kpi-tile__label {
  display: block;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 4px;
}

.kpi-tile__sub {
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.kpi-tile__val-row {
  display: flex;
  align-items: baseline;
  gap: 2px;
}

.kpi-tile__val {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  transition: color 0.3s ease;
}

.kpi-tile__unit {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

/* Progress bar inside KPI tile */
.kpi-tile__bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.kpi-tile__bar-fill {
  height: 100%;
  border-radius: 0 2px 2px 0;
  transition:
    width 1s ease,
    background 0.3s;
}

/* Incident KPI tile */
.kpi-tile--incidents {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}

.kpi-tile__inc-row {
  display: flex;
  align-items: center;
  justify-content: space-around;
}

.kpi-tile__inc-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.kpi-tile__inc-val {
  font-size: 1.4rem;
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.kpi-tile__inc-label {
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.kpi-tile__inc-divider {
  width: 1px;
  height: 28px;
  background: rgba(var(--v-theme-on-surface), 0.07);
}

.kpi-tile__inc-footer {
  display: flex;
  align-items: center;
  font-size: 0.68rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

/* ═══ Main Grid ══════════════════════════════════════════════ */
.dash__grid {
  display: grid;
  grid-template-columns: 1fr 380px;
  gap: 20px;
  align-items: start;
}

@media (max-width: 1264px) {
  .dash__grid {
    grid-template-columns: 1fr;
  }
}

.dash__col-main,
.dash__col-side {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* ═══ Section ════════════════════════════════════════════════ */
.dash__section {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 16px;
  padding: 20px;
}

.dash__section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.dash__section-title {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
  gap: 8px;
}

.dash__live-count {
  font-size: 0.65rem;
  font-weight: 800;
  background: rgba(var(--v-theme-primary), 0.15);
  color: rgb(var(--v-theme-primary));
  padding: 1px 7px;
  border-radius: 100px;
}

.dash__range-tag {
  font-size: 0.68rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
  background: rgba(var(--v-theme-on-surface), 0.04);
  padding: 3px 8px;
  border-radius: 6px;
}

.dash__view-all-btn {
  font-size: 0.78rem !important;
  opacity: 0.6;
  transition: opacity 0.15s;
}

.dash__view-all-btn:hover {
  opacity: 1;
}

/* ═══ Device Feed ════════════════════════════════════════════ */
.dash__device-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.dash__device-row {
  display: grid;
  grid-template-columns: 10px 1fr auto auto;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border-radius: 10px;
  cursor: pointer;
  border: 1px solid transparent;
  transition:
    background 0.15s,
    border-color 0.15s;
}

@media (max-width: 600px) {
  .dash__device-row {
    grid-template-columns: 8px 1fr auto;
    gap: 8px;
    padding: 12px 10px;
  }
}

.dash__device-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-color: rgba(var(--v-theme-on-surface), 0.07);
}

.dash__device-row--flash {
  animation: row-flash 1.5s ease;
}

@keyframes row-flash {
  0% {
    background: rgba(var(--v-theme-primary), 0.1);
    border-color: rgba(var(--v-theme-primary), 0.2);
  }
  100% {
    background: transparent;
    border-color: transparent;
  }
}

.dash__dev-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  justify-self: center;
}

.dash__dev-dot--online {
  background: #34d399;
  box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.4);
  animation: dev-ping 2s infinite;
}
.dash__dev-dot--offline {
  background: rgba(var(--v-theme-on-surface), 0.2);
}
.dash__dev-dot--warning {
  background: #fbbf24;
}
.dash__dev-dot--critical {
  background: #f87171;
  animation: dev-ping-red 1.5s infinite;
}
.dash__dev-dot--unknown {
  background: rgba(var(--v-theme-on-surface), 0.15);
}

@keyframes dev-ping {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.4);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(52, 211, 153, 0);
  }
}

@keyframes dev-ping-red {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.5);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(248, 113, 113, 0);
  }
}

.dash__dev-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dash__dev-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.85);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dash__dev-ip {
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-family: monospace;
}

.dash__dev-metric {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 100px;
}

.dash__dev-metric-label {
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.3);
  width: 26px;
  flex-shrink: 0;
}

.dash__dev-bar-wrap {
  flex: 1;
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 2px;
  overflow: hidden;
}

.dash__dev-bar-fill {
  height: 100%;
  border-radius: 2px;
  transition:
    width 1.2s cubic-bezier(0.4, 0, 0.2, 1),
    background 0.3s;
}

.dash__dev-metric-val {
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  width: 30px;
  text-align: right;
  transition: color 0.3s;
}

.dash__dev-badge {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 2px 7px;
  border-radius: 6px;
  white-space: nowrap;
}

.dash__dev-badge--online {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}
.dash__dev-badge--offline {
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.3);
}
.dash__dev-badge--warning {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.dash__dev-badge--critical {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.dash__dev-badge--unknown {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.25);
}

.dash__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-size: 0.85rem;
}

/* ═══ Incident Panel ═════════════════════════════════════════ */
.dash__inc-count-badge {
  font-size: 0.62rem;
  font-weight: 800;
  background: rgba(var(--v-theme-error), 0.15);
  color: rgb(var(--v-theme-error));
  padding: 1px 7px;
  border-radius: 100px;
}

.dash__inc-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.dash__inc-item {
  display: flex;
  gap: 10px;
  padding: 11px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  cursor: pointer;
  border: 1px solid transparent;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.dash__inc-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-on-surface), 0.07);
}

.dash__inc-item--flash {
  animation: inc-flash 2s ease;
}

@keyframes inc-flash {
  0% {
    background: rgba(var(--v-theme-error), 0.12);
    border-color: rgba(var(--v-theme-error), 0.25);
  }
  100% {
    background: rgba(var(--v-theme-on-surface), 0.02);
    border-color: transparent;
  }
}

.dash__inc-bar {
  width: 3px;
  border-radius: 10px;
  flex-shrink: 0;
  min-height: 40px;
}

.dash__inc-item--critical .dash__inc-bar {
  background: #f87171;
}
.dash__inc-item--warning .dash__inc-bar {
  background: #fbbf24;
}
.dash__inc-item--info .dash__inc-bar {
  background: #60a5fa;
}

.dash__inc-content {
  flex: 1;
  min-width: 0;
}

.dash__inc-top {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.dash__inc-sev-icon {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.dash__inc-item--critical .dash__inc-sev-icon {
  color: #f87171;
}
.dash__inc-item--warning .dash__inc-sev-icon {
  color: #fbbf24;
}
.dash__inc-item--info .dash__inc-sev-icon {
  color: #60a5fa;
}

.dash__inc-device {
  flex: 1;
  font-size: 0.82rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dash__inc-time {
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  white-space: nowrap;
  flex-shrink: 0;
}

.dash__inc-msg {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0 0 5px;
}

.dash__inc-status-row {
  display: flex;
}

.dash__inc-status {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 6px;
  border-radius: 5px;
}

.dash__inc-status--open {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.dash__inc-status--acknowledged {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.dash__inc-status--resolved {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}

/* ═══ All Clear ══════════════════════════════════════════════ */
.dash__all-clear {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 0;
  text-align: center;
  gap: 8px;
}

.dash__all-clear-ring {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  border: 2px solid rgba(52, 211, 153, 0.2);
  background: rgba(52, 211, 153, 0.07);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: ring-pulse 3s infinite ease-in-out;
}

@keyframes ring-pulse {
  0%,
  100% {
    border-color: rgba(52, 211, 153, 0.2);
  }
  50% {
    border-color: rgba(52, 211, 153, 0.5);
    box-shadow: 0 0 16px rgba(52, 211, 153, 0.15);
  }
}

.dash__all-clear-title {
  font-size: 0.9rem;
  font-weight: 700;
  color: #34d399;
  margin: 0;
}

.dash__all-clear-sub {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  margin: 0;
}

/* ═══ List Transitions ═══════════════════════════════════════ */
.device-list-enter-active,
.incident-list-enter-active {
  transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

.device-list-leave-active,
.incident-list-leave-active {
  transition: all 0.25s ease;
  position: absolute;
  width: 100%;
}

.device-list-enter-from,
.incident-list-enter-from {
  opacity: 0;
  transform: translateY(-20px);
}

/* ═══ Density Overrides ═══════════════════════════════════════ */

/* --- Standard Density --- */
.dash--standard {
  gap: 12px;
}
.dash--standard .dash__kpi-strip {
  gap: 8px;
}
.dash--standard .kpi-tile {
  padding: 10px 14px;
  gap: 10px;
}
.dash--standard .kpi-tile__icon {
  width: 32px;
  height: 32px;
}
.dash--standard .kpi-tile__val {
  font-size: 1.25rem;
}
.dash--standard .dash__grid {
  gap: 12px;
}
.dash--standard .dash__section {
  padding: 14px;
}
.dash--standard .dash__device-row {
  padding: 6px 8px;
  gap: 10px;
}
.dash--standard .dash__inc-item {
  padding: 8px;
}

/* --- Compact Density --- */
.dash--compact {
  gap: 8px;
}
.dash--compact .dash__header {
  gap: 8px;
}
.dash--compact .dash__title {
  font-size: 1.2rem;
}
.dash--compact .dash__kpi-strip {
  gap: 6px;
}
.dash--compact .kpi-tile {
  padding: 6px 10px;
  gap: 8px;
  border-radius: 10px;
}
.dash--compact .kpi-tile__icon {
  width: 28px;
  height: 28px;
}
.dash--compact .kpi-tile__icon .v-icon {
  font-size: 14px !important;
}
.dash--compact .kpi-tile__val {
  font-size: 1.1rem;
}
.dash--compact .kpi-arc-svg, 
.dash--compact .kpi-tile__arc {
  width: 38px;
  height: 38px;
}
.dash--compact .kpi-arc-val {
  font-size: 0.7rem;
}
.dash--compact .dash__grid {
  gap: 8px;
}
.dash--compact .dash__section {
  padding: 10px;
  border-radius: 12px;
}
.dash--compact .dash__section-head {
  margin-bottom: 8px;
}
.dash--compact .dash__device-row {
  padding: 4px 6px;
  gap: 8px;
  border-radius: 8px;
}
.dash--compact .dash__dev-name {
  font-size: 0.78rem;
}
.dash--compact .dash__dev-ip {
  font-size: 0.65rem;
}
.dash--compact .dash__dev-metric {
  min-width: 80px;
}
.dash--compact .dash__inc-item {
  padding: 6px;
  gap: 8px;
  border-radius: 8px;
}
.dash--compact .dash__inc-device {
  font-size: 0.75rem;
}
.dash--compact .dash__inc-msg {
  font-size: 0.72rem;
}
.dash--compact .dash__inc-bar {
  min-height: 30px;
}

.device-list-leave-to,
.incident-list-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

.device-list-move,
.incident-list-move {
  transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

/* ═══ Gap util ═══════════════════════════════════════════════ */
.gap-2 {
  gap: 8px;
}
.d-flex {
  display: flex !important;
}
.align-center {
  align-items: center !important;
}
</style>

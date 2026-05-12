<script setup>
import { inject, computed, ref } from "vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { formatRelativeTime, formatUptime } from "@utils/format";
import axios from "@utils/axios";

const { liveLatestMetrics, device, currentTime, pollNow, isPolling } =
  inject("deviceContext");
const { getMetricColor } = useDeviceStatus();

const activeDbTab = ref(null);

// Get database configs from device
const databaseConfigs = computed(() => {
  return device.value?.databases || [];
});

// All database metrics (raw)
const allDbMetrics = computed(() => {
  return liveLatestMetrics.database || {};
});

// Check if we have multi-database setup (prefixed identifiers like "mysql_server:uptime")
const isMultiDb = computed(() => {
  const keys = Object.keys(allDbMetrics.value);
  return keys.some((k) => k.includes(":"));
});

// Get unique database prefixes from metric identifiers
const dbPrefixes = computed(() => {
  if (!isMultiDb.value) return [];
  const prefixes = new Set();
  for (const key of Object.keys(allDbMetrics.value)) {
    const colonIdx = key.indexOf(":");
    if (colonIdx > 0) {
      prefixes.add(key.substring(0, colonIdx));
    }
  }

  return [...prefixes];
});

// Get metrics for a specific database prefix
const getMetricsForPrefix = (prefix) => {
  const result = {};
  for (const [key, value] of Object.entries(allDbMetrics.value)) {
    if (key.startsWith(prefix + ":")) {
      const shortKey = key.substring(prefix.length + 1);
      result[shortKey] = value;
    }
  }
  return result;
};

// For single-db legacy mode, use all metrics as-is
const singleDbMetrics = computed(() => {
  if (isMultiDb.value) return {};
  return allDbMetrics.value;
});

// Set initial tab
const activeTabMetrics = computed(() => {
  if (!isMultiDb.value) return singleDbMetrics.value;
  if (!activeDbTab.value && dbPrefixes.value.length > 0) {
    activeDbTab.value = dbPrefixes.value[0];
  }
  return activeDbTab.value ? getMetricsForPrefix(activeDbTab.value) : {};
});

// Find the label for a prefix from database configs
const getLabelForPrefix = (prefix) => {
  const cfg = databaseConfigs.value.find((db) => {
    const slug = db.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return slug === prefix;
  });
  return cfg?.label || prefix.charAt(0).toUpperCase() + prefix.slice(1);
};

const lastUpdate = computed(() => {
  const metrics = Object.values(activeTabMetrics.value);
  if (metrics.length === 0) return null;
  const timestamps = metrics
    .map((m) => new Date(m.collected_at || m.timestamp || 0).getTime())
    .filter((t) => t > 0);
  return timestamps.length > 0 ? Math.max(...timestamps) : null;
});

// Detect the current database type for the active tab
const currentDbType = computed(() => {
  // 1. Try to get type from current metrics metadata
  const metrics = Object.values(activeTabMetrics.value);
  if (metrics.length > 0) {
    const metaType = metrics.find((m) => m.metadata?.db_type)?.metadata
      ?.db_type;
    if (metaType) return metaType;
  }

  // 2. Fallback to device or config
  if (!isMultiDb.value) return device.value?.db_type || "mysql";
  const prefix =
    activeDbTab.value ||
    (dbPrefixes.value.length > 0 ? dbPrefixes.value[0] : null);

  if (!prefix) return "mysql";

  const cfg = databaseConfigs.value.find((db) => {
    const slug = db.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return slug === prefix;
  });
  return cfg?.db_type || "mysql";
});

const replicationMetrics = computed(() => {
  const metrics = activeTabMetrics.value;
  return {
    io_running: metrics.slave_io_running,
    sql_running: metrics.slave_sql_running,
    seconds_behind: metrics.seconds_behind_master,
  };
});

const generalMetrics = computed(() => {
  const metrics = activeTabMetrics.value;
  const type = currentDbType.value;

  if (type === "mssql") {
    return [
      {
        label: "Uptime",
        value: metrics.uptime
          ? metrics.uptime.value +
            Math.floor(
              (currentTime.value -
                new Date(
                  metrics.uptime.collected_at ||
                    metrics.uptime.timestamp ||
                    Date.now(),
                ).getTime()) /
                1000,
            )
          : 0,
        unit: "s",
        icon: "mdi-clock-outline",
        color: "primary",
      },
      {
        label: "Connections",
        value: metrics.threads?.value,
        unit: "",
        icon: "mdi-transit-connection",
        color: "info",
      },
      {
        label: "Questions",
        value: metrics.questions?.value,
        unit: "",
        icon: "mdi-help-circle-outline",
        color: "secondary",
      },
      {
        label: "Slow Queries",
        value: metrics.slow_queries?.value,
        unit: "",
        icon: "mdi-timer-slow",
        color: "error",
      },
      {
        label: "Open Tables",
        value: metrics.open_tables?.value,
        unit: "",
        icon: "mdi-file-cabinet",
        color: "warning",
      },
      {
        label: "Queries / Sec",
        value: metrics.queries_per_second_avg?.value,
        unit: "",
        icon: "mdi-speedometer",
        color: "success",
      },
      {
        label: "CPU Busy",
        value: metrics.cpu_busy?.value,
        unit: " ticks",
        icon: "mdi-cpu-64-bit",
        color: "warning",
      },
      {
        label: "IO Busy",
        value: metrics.io_busy?.value,
        unit: " ticks",
        icon: "mdi-harddisk",
        color: "error",
      },
      {
        label: "Transactions",
        value: metrics.transactions?.value,
        unit: "",
        icon: "mdi-swap-horizontal",
        color: "deep-purple",
      },
    ].filter((m) => m.value !== undefined);
  }

  return [
    {
      label: "Uptime",
      value: metrics.uptime
        ? metrics.uptime.value +
          Math.floor(
            (currentTime.value -
              new Date(
                metrics.uptime.collected_at ||
                  metrics.uptime.timestamp ||
                  Date.now(),
              ).getTime()) /
              1000,
          )
        : 0,
      unit: "s",
      icon: "mdi-clock-outline",
      color: "primary",
    },
    {
      label: "Threads",
      value: metrics.threads?.value,
      unit: "",
      icon: "mdi-transit-connection",
      color: "info",
    },
    {
      label: "Questions",
      value: metrics.questions?.value,
      unit: "",
      icon: "mdi-help-circle-outline",
      color: "secondary",
    },
    {
      label: "Slow Queries",
      value: metrics.slow_queries?.value,
      unit: "",
      icon: "mdi-timer-slow",
      color: "error",
    },
    {
      label: "Open Tables",
      value: metrics.open_tables?.value,
      unit: "",
      icon: "mdi-file-cabinet",
      color: "warning",
    },
    {
      label: "Flush Tables",
      value: metrics.flush_tables?.value,
      unit: "",
      icon: "mdi-refresh",
      color: "deep-purple",
    },
    {
      label: "Queries / Sec",
      value: metrics.queries_per_second_avg?.value,
      unit: "",
      icon: "mdi-speedometer",
      color: "success",
    },
  ].filter((m) => m.value !== undefined);
});

const hasDatabase = computed(() => {
  return Object.keys(allDbMetrics.value).length > 0;
});

const isSlave = computed(() => {
  return (
    replicationMetrics.value.io_running !== undefined ||
    replicationMetrics.value.sql_running !== undefined
  );
});

const activeDatabases = computed(() => {
  return (
    activeTabMetrics.value.active_databases_list?.metadata?.databases || []
  );
});

const slowQueries = computed(() => {
  return activeTabMetrics.value.slow_queries_list?.metadata?.queries || [];
});

const runningQueries = computed(() => {
  return activeTabMetrics.value.active_queries_list?.metadata?.queries || [];
});

const openTablesList = computed(() => {
  return activeTabMetrics.value.open_tables_list?.metadata?.tables || [];
});

const dbHeaders = [
  { title: "Database", key: "name", align: "start", sortable: true },
  {
    title: "Connections",
    key: "connections",
    align: "center",
    sortable: true,
  },
  {
    title: "Active Queries",
    key: "active_queries",
    align: "center",
    sortable: true,
  },
];

const slowHeaders = [
  { title: "ID", key: "id", align: "start", width: "70px" },
  { title: "Status", key: "is_historical", align: "center", width: "100px" },
  { title: "User/Host", key: "user", align: "start" },
  { title: "DB", key: "db", align: "start" },
  { title: "Time", key: "time", align: "center", width: "90px" },
  { title: "Query", key: "query", align: "start" },
  {
    title: "Actions",
    key: "actions",
    align: "center",
    width: "80px",
    sortable: false,
  },
];

const runningHeaders = [
  { title: "ID", key: "id", align: "start", width: "70px" },
  { title: "User", key: "user", align: "start" },
  { title: "DB", key: "db", align: "start" },
  { title: "State", key: "state", align: "start" },
  { title: "Duration", key: "time", align: "center", width: "100px" },
  { title: "Query", key: "query", align: "start" },
];

const openHeaders = [
  { title: "Database", key: "db", align: "start" },
  { title: "Table", key: "table", align: "start" },
  { title: "In Use", key: "in_use", align: "center" },
  { title: "Locked", key: "locked", align: "center" },
];

const formatNumber = (val) => {
  if (val === undefined || val === null) return "0";
  const num = Number(val);
  if (isNaN(num)) return val;
  // If it's a whole number, don't show decimals. Otherwise show up to 2.
  return num % 1 === 0 ? num.toString() : num.toFixed(2);
};

// SQL Enhancement Logic
const optimizingQueryId = ref(null);
const optimizationResult = ref(null);
const optimizationDialog = ref(false);
const enhancementError = ref(null);

const enhanceQuery = async (item) => {
  optimizingQueryId.value = item.id + (item.is_historical ? "-hist" : "-live");
  enhancementError.value = null;
  optimizationResult.value = null;
  optimizationDialog.value = true;

  try {
    const res = await axios.post(`/devices/${device.value.id}/optimize-query`, {
      query: item.query,
    });
    if (res.success) {
      optimizationResult.value = res;
    } else {
      enhancementError.value = res.error || "Failed to optimize query";
    }
  } catch (err) {
    enhancementError.value =
      err.response?.data?.message || err.message || "An error occurred";
  } finally {
    optimizingQueryId.value = null;
  }
};

const copyToClipboard = (text) => {
  navigator.clipboard.writeText(text);
};
</script>

<template>
  <div class="db-container">
    <div v-if="!hasDatabase" class="db-empty">
      <v-icon size="64" color="grey-lighten-1" class="mb-4"
        >mdi-database-off-outline</v-icon
      >
      <h3 class="text-h6 mb-2">No Database Metrics</h3>
      <p class="text-body-2 text-medium-emphasis">
        We couldn't detect any database metrics for this device. Make sure the
        database (MySQL, MariaDB or SQL Server) is running and the configuration
        is
        <strong>active</strong>.
      </p>
    </div>

    <template v-else>
      <!-- Header / Controls -->
      <div class="d-flex align-center justify-space-between mb-4">
        <div class="d-flex align-center">
          <div class="live-indicator mr-3">
            <span class="live-indicator__dot"></span>
            <span class="text-caption font-weight-bold text-uppercase"
              >Live</span
            >
          </div>
          <span v-if="lastUpdate" class="text-caption text-medium-emphasis">
            Updated {{ formatRelativeTime(lastUpdate, currentTime.value) }}
          </span>
        </div>

        <v-btn
          prepend-icon="mdi-refresh"
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="isPolling"
          @click="pollNow"
        >
          Refresh Now
        </v-btn>
      </div>

      <!-- Multi-DB Tabs -->
      <v-tabs
        v-if="isMultiDb && dbPrefixes.length > 1"
        v-model="activeDbTab"
        density="compact"
        class="mb-4"
        color="primary"
      >
        <v-tab v-for="prefix in dbPrefixes" :key="prefix" :value="prefix">
          <v-icon start size="18">mdi-database</v-icon>
          {{ getLabelForPrefix(prefix) }}
        </v-tab>
      </v-tabs>

      <!-- Replication Status -->
      <div v-if="isSlave" class="db-section">
        <div class="db-section__title">
          <v-icon size="16" class="mr-2">mdi-sync</v-icon>
          Replication Status
        </div>

        <div class="db-grid">
          <div
            class="db-card"
            :class="
              replicationMetrics.io_running?.value
                ? 'border-left-success'
                : 'border-left-error'
            "
          >
            <div class="db-card__label">IO Thread</div>
            <div
              :class="[
                'db-card__value',
                replicationMetrics.io_running?.value
                  ? 'text-success'
                  : 'text-error',
              ]"
            >
              {{
                replicationMetrics.io_running?.metadata?.text ||
                (replicationMetrics.io_running?.value ? "Yes" : "No")
              }}
            </div>
            <v-icon
              :color="
                replicationMetrics.io_running?.value ? 'success' : 'error'
              "
              class="db-card__icon"
            >
              {{
                replicationMetrics.io_running?.value
                  ? "mdi-check-circle"
                  : "mdi-alert-circle"
              }}
            </v-icon>
          </div>

          <div
            class="db-card"
            :class="
              replicationMetrics.sql_running?.value
                ? 'border-left-success'
                : 'border-left-error'
            "
          >
            <div class="db-card__label">SQL Thread</div>
            <div
              :class="[
                'db-card__value',
                replicationMetrics.sql_running?.value
                  ? 'text-success'
                  : 'text-error',
              ]"
            >
              {{
                replicationMetrics.sql_running?.metadata?.text ||
                (replicationMetrics.sql_running?.value ? "Yes" : "No")
              }}
            </div>
            <v-icon
              :color="
                replicationMetrics.sql_running?.value ? 'success' : 'error'
              "
              class="db-card__icon"
            >
              {{
                replicationMetrics.sql_running?.value
                  ? "mdi-check-circle"
                  : "mdi-alert-circle"
              }}
            </v-icon>
          </div>

          <div
            class="db-card"
            :class="
              replicationMetrics.seconds_behind?.value > 60
                ? 'border-left-warning'
                : 'border-left-primary'
            "
          >
            <div class="db-card__label">Seconds Behind Master</div>
            <div
              :class="[
                'db-card__value',
                replicationMetrics.seconds_behind?.value > 60
                  ? 'text-warning'
                  : 'text-primary',
              ]"
            >
              {{ replicationMetrics.seconds_behind?.value ?? "0" }}s
            </div>
            <v-icon color="primary" class="db-card__icon"
              >mdi-timer-outline</v-icon
            >
          </div>
        </div>
      </div>

      <!-- General Stats -->
      <div class="db-section">
        <div class="db-section__title">
          <v-icon size="16" class="mr-2">mdi-database</v-icon>
          General Statistics
        </div>

        <div class="db-grid">
          <div
            v-for="m in generalMetrics"
            :key="m.label"
            class="db-card"
            :class="`border-left-${m.color}`"
          >
            <div class="db-card__label">{{ m.label }}</div>
            <div class="db-card__value">
              <template v-if="m.label === 'Uptime'">
                {{ formatUptime(m.value) }}
              </template>
              <template v-else>
                {{ formatNumber(m.value) }}{{ m.unit }}
              </template>
            </div>
            <v-icon :color="m.color" class="db-card__icon">{{ m.icon }}</v-icon>
          </div>
        </div>
      </div>

      <!-- Active Databases List -->
      <div v-if="activeDatabases.length > 0" class="db-section mt-6">
        <div class="db-section__title">
          <v-icon size="16" class="mr-2">mdi-database-search</v-icon>
          Active Databases ({{ activeDatabases.length }})
        </div>
        <div class="db-table-wrap mt-3">
          <v-data-table
            :headers="dbHeaders"
            :items="activeDatabases"
            density="compact"
            class="db-table"
            hide-default-footer
            hover
          >
            <template v-slot:item.name="{ item }">
              <span class="text-subtitle-2 font-weight-bold text-primary">{{
                item.name
              }}</span>
            </template>

            <template v-slot:item.connections="{ item }">
              <v-chip
                size="small"
                color="info"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ item.connections }}
              </v-chip>
            </template>

            <template v-slot:item.active_queries="{ item }">
              <v-chip
                size="small"
                :color="item.active_queries > 0 ? 'warning' : 'grey-lighten-1'"
                :variant="item.active_queries > 0 ? 'flat' : 'tonal'"
                class="font-weight-bold"
              >
                {{ item.active_queries }}
              </v-chip>
            </template>
          </v-data-table>
        </div>
      </div>

      <!-- Running Queries List -->
      <div v-if="runningQueries.length > 0" class="db-section mt-8">
        <div class="db-section__title text-success">
          <v-icon size="18" class="mr-2" color="success"
            >mdi-play-circle</v-icon
          >
          Running Queries ({{ runningQueries.length }})
        </div>
        <p class="text-caption text-medium-emphasis mb-1">
          Currently executing queries on the server.
        </p>
        <div class="db-table-wrap mt-2 border-success">
          <v-data-table
            :headers="runningHeaders"
            :items="runningQueries"
            density="compact"
            class="db-table"
            hide-default-footer
            hover
          >
            <template v-slot:item.user="{ item }">
              <div class="d-flex flex-column">
                <span class="text-caption font-weight-bold">{{
                  item.user
                }}</span>
                <span
                  class="text-grey text-caption"
                  style="font-size: 10px !important"
                  >{{ item.host }}</span
                >
              </div>
            </template>

            <template v-slot:item.state="{ item }">
              <span class="text-caption font-italic text-medium-emphasis">{{
                item.state || "executing"
              }}</span>
            </template>

            <template v-slot:item.time="{ item }">
              <v-chip
                size="small"
                :color="
                  item.time > 10
                    ? 'error'
                    : item.time > 2
                      ? 'warning'
                      : 'success'
                "
                variant="flat"
                class="font-weight-bold"
              >
                {{ item.time }}s
              </v-chip>
            </template>

            <template v-slot:item.query="{ item }">
              <div class="query-cell">
                <code>{{ item.query }}</code>
              </div>
            </template>
          </v-data-table>
        </div>
      </div>

      <!-- Open Tables List -->
      <div v-if="openTablesList.length > 0" class="db-section mt-8">
        <div class="db-section__title text-info">
          <v-icon size="18" class="mr-2" color="info">mdi-table-clock</v-icon>
          Open Tables / Locks ({{ openTablesList.length }})
        </div>
        <p class="text-caption text-medium-emphasis mb-1">
          Tables currently in use or locked by active sessions.
        </p>
        <div class="db-table-wrap mt-2">
          <v-data-table
            :headers="openHeaders"
            :items="openTablesList"
            density="compact"
            class="db-table"
            hide-default-footer
            hover
          >
            <template v-slot:item.db="{ item }">
              <span class="text-caption font-weight-bold">{{ item.db }}</span>
            </template>
            <template v-slot:item.table="{ item }">
              <span class="text-caption text-primary font-weight-bold">{{
                item.table
              }}</span>
            </template>
            <template v-slot:item.in_use="{ item }">
              <v-chip
                size="x-small"
                :color="item.in_use > 0 ? 'warning' : 'grey'"
                variant="flat"
                class="font-weight-bold"
              >
                {{ item.in_use }}
              </v-chip>
            </template>
            <template v-slot:item.locked="{ item }">
              <v-chip
                size="x-small"
                :color="item.locked > 0 ? 'error' : 'grey'"
                variant="flat"
                class="font-weight-bold"
              >
                {{ item.locked }}
              </v-chip>
            </template>
          </v-data-table>
        </div>
      </div>

      <!-- Slow Queries List -->
      <div v-if="slowQueries.length > 0" class="db-section mt-8">
        <div class="db-section__title text-error">
          <v-icon size="18" class="mr-2" color="error"
            >mdi-alert-octagon</v-icon
          >
          Slow Queries (Total: {{ activeTabMetrics.slow_queries?.value || 0 }},
          Visible: {{ slowQueries.length }})
        </div>
        <p class="text-caption text-medium-emphasis mb-1">
          Recent queries that exceeded the slow query threshold.
        </p>
        <div class="db-table-wrap mt-2 border-error">
          <v-data-table
            :headers="slowHeaders"
            :items="slowQueries"
            density="compact"
            class="db-table"
            hide-default-footer
            hover
          >
            <template v-slot:item.is_historical="{ item }">
              <v-chip
                size="x-small"
                :color="item.is_historical ? 'grey' : 'error'"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ item.is_historical ? "HISTORY" : "LIVE" }}
              </v-chip>
            </template>

            <template v-slot:item.user="{ item }">
              <div class="d-flex flex-column">
                <span class="text-caption font-weight-bold">{{
                  item.user
                }}</span>
                <span
                  v-if="item.is_historical"
                  class="text-grey text-caption"
                  style="font-size: 10px !important"
                  >{{ item.start_time }}</span
                >
                <span
                  v-else
                  class="text-grey text-caption"
                  style="font-size: 10px !important"
                  >{{ item.host }}</span
                >
              </div>
            </template>

            <template v-slot:item.time="{ item }">
              <v-chip
                size="small"
                :color="item.time > 30 ? 'error' : 'warning'"
                variant="flat"
                class="font-weight-bold"
              >
                {{ item.time }}s
              </v-chip>
            </template>

            <template v-slot:item.query="{ item }">
              <div class="query-cell">
                <code>{{ item.query }}</code>
              </div>
            </template>

            <template v-slot:item.actions="{ item }">
              <v-btn
                icon="mdi-auto-fix"
                variant="text"
                size="x-small"
                color="primary"
                :loading="
                  optimizingQueryId ===
                  item.id + (item.is_historical ? '-hist' : '-live')
                "
                @click="enhanceQuery(item)"
              >
                <v-tooltip activator="parent" location="top"
                  >Enhance with AI</v-tooltip
                >
              </v-btn>
            </template>
          </v-data-table>
        </div>
      </div>
    </template>

    <!-- Enhancement Result Dialog -->
    <v-dialog v-model="optimizationDialog" max-width="800px" scrollable>
      <v-card rounded="xl" class="optimization-card">
        <v-card-title class="d-flex align-center py-4 px-6">
          <v-icon color="primary" class="mr-3">mdi-sparkles</v-icon>
          <span class="text-h6 font-weight-bold">AI Query Optimizer</span>
          <v-spacer></v-spacer>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            @click="optimizationDialog = false"
          ></v-btn>
        </v-card-title>

        <v-divider></v-divider>

        <v-card-text class="pa-6">
          <div
            v-if="optimizingQueryId"
            class="d-flex flex-column align-center py-10"
          >
            <v-progress-circular
              indeterminate
              color="primary"
              size="64"
              width="6"
              class="mb-4"
            ></v-progress-circular>
            <div class="text-h6">Analyzing Query...</div>
            <div class="text-caption text-medium-emphasis">
              Consulting AI model for performance improvements
            </div>
          </div>

          <div
            v-else-if="enhancementError"
            class="d-flex flex-column align-center py-10"
          >
            <v-icon size="64" color="error" class="mb-4"
              >mdi-alert-circle-outline</v-icon
            >
            <div class="text-h6 text-error">Optimization Failed</div>
            <div class="text-body-2 text-medium-emphasis text-center mt-2">
              {{ enhancementError }}
            </div>
            <v-btn
              color="primary"
              variant="tonal"
              class="mt-6"
              @click="optimizationDialog = false"
              >Close</v-btn
            >
          </div>

          <div v-else-if="optimizationResult" class="optimization-content">
            <!-- Optimized Query -->
            <div class="mb-6">
              <div class="d-flex align-center justify-space-between mb-2">
                <span class="text-overline font-weight-bold text-primary"
                  >Optimized SQL</span
                >
                <v-btn
                  size="x-small"
                  variant="text"
                  prepend-icon="mdi-content-copy"
                  @click="copyToClipboard(optimizationResult.optimized_query)"
                >
                  Copy Query
                </v-btn>
              </div>
              <div class="code-block">
                <code>{{ optimizationResult.optimized_query }}</code>
              </div>
            </div>

            <!-- Explanation -->
            <div class="mb-6">
              <span
                class="text-overline font-weight-bold text-primary d-block mb-2"
                >Optimization Explanation</span
              >
              <p class="text-body-2 text-medium-emphasis">
                {{ optimizationResult.explanation }}
              </p>
            </div>

            <!-- Index Suggestions -->
            <div
              v-if="optimizationResult.index_suggestions?.length"
              class="mb-6"
            >
              <span
                class="text-overline font-weight-bold text-primary d-block mb-2"
                >Recommended Indexes</span
              >
              <div class="d-flex flex-wrap gap-2">
                <v-chip
                  v-for="idx in optimizationResult.index_suggestions"
                  :key="idx"
                  size="small"
                  color="success"
                  variant="tonal"
                  class="font-weight-medium"
                >
                  {{ idx }}
                </v-chip>
              </div>
            </div>

            <!-- Performance Tips -->
            <div v-if="optimizationResult.performance_tips?.length">
              <span
                class="text-overline font-weight-bold text-primary d-block mb-2"
                >Pro Tips</span
              >
              <ul class="tips-list">
                <li
                  v-for="tip in optimizationResult.performance_tips"
                  :key="tip"
                  class="text-caption text-medium-emphasis"
                >
                  {{ tip }}
                </li>
              </ul>
            </div>
          </div>
        </v-card-text>

        <v-divider></v-divider>
        <v-card-actions class="pa-4 bg-grey-lighten-5">
          <v-spacer></v-spacer>
          <v-btn variant="text" rounded="lg" @click="optimizationDialog = false"
            >Close</v-btn
          >
          <v-btn
            v-if="optimizationResult"
            color="primary"
            variant="flat"
            rounded="lg"
            prepend-icon="mdi-check"
            @click="optimizationDialog = false"
          >
            Got it
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.db-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.db-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  text-align: center;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-radius: 16px;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
}

.db-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.db-section__title {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.db-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.db-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 12px;
  padding: 16px;
  position: relative;
  overflow: hidden;
}

.db-card__label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  opacity: 0.5;
  margin-bottom: 4px;
}

.db-card__value {
  font-size: 20px;
  font-weight: 700;
}

.db-card__icon {
  position: absolute;
  right: -8px;
  bottom: -8px;
  font-size: 48px !important;
  opacity: 0.05;
}

.live-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(16, 185, 129, 0.1);
  color: #10b981;
  padding: 2px 8px;
  border-radius: 4px;
}

.live-indicator__dot {
  width: 6px;
  height: 6px;
  background: #10b981;
  border-radius: 50%;
  animation: live-pulse 2s infinite;
}

@keyframes live-pulse {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 6px rgba(16, 185, 129, 0);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
  }
}

.db-table-wrap {
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}

.db-table {
  background: transparent !important;
}

.db-table th {
  background: rgba(var(--v-theme-on-surface), 0.03) !important;
  color: rgba(var(--v-theme-on-surface), 0.6) !important;
}

.query-cell {
  max-width: 600px;
  word-break: break-all;
  white-space: normal;
  font-family: monospace;
  font-size: 11px;
}

.query-cell code {
  background: rgba(var(--v-theme-on-surface), 0.05);
  padding: 2px 4px;
  border-radius: 4px;
}

.border-error {
  border: 1px solid rgba(var(--v-theme-error), 0.3) !important;
}

.border-success {
  border: 1px solid rgba(var(--v-theme-success), 0.3) !important;
}

.border-left-primary {
  border-left: 4px solid #3b82f6 !important;
}
.border-left-info {
  border-left: 4px solid #0ea5e9 !important;
}
.border-left-secondary {
  border-left: 4px solid #8b5cf6 !important;
}
.border-left-error {
  border-left: 4px solid #ef4444 !important;
}
.border-left-warning {
  border-left: 4px solid #f59e0b !important;
}
.border-left-success {
  border-left: 4px solid #10b981 !important;
}
.border-left-deep-purple {
  border-left: 4px solid #673ab7 !important;
}

.text-success {
  color: #10b981 !important;
}
.text-error {
  color: #ef4444 !important;
}
.text-warning {
  color: #f59e0b !important;
}
.text-primary {
  color: #3b82f6 !important;
}

.optimization-card {
  overflow: hidden;
}

.code-block {
  background: rgba(var(--v-theme-on-surface), 0.05);
  padding: 16px;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  font-family: "Fira Code", "Roboto Mono", monospace;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.code-block code {
  color: var(--v-theme-primary);
}

.gap-2 {
  gap: 8px;
}

.tips-list {
  padding-left: 20px;
  margin: 0;
}

.tips-list li {
  margin-bottom: 4px;
}
</style>

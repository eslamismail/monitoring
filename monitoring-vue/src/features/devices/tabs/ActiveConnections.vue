<script setup>
import {
  ref,
  onMounted,
  onUnmounted,
  inject,
  computed,
  watch,
  nextTick,
} from "vue";

import { useSocket } from "@composables/useSocket";
import axios from "@utils/axios";
import { formatRelativeTime } from "@utils/format";

import Highcharts from "highcharts";
import HighchartsMap from "highcharts/modules/map.js";
import worldTopo from "@highcharts/map-collection/custom/world.topo.json";

// Initialize Highmaps module (guard against double-init on HMR)
if (!Highcharts.mapChart) {
  HighchartsMap(Highcharts);
}

const { device, isPolling, pollNow } = inject("deviceContext");
const { on, join } = useSocket();

const loading = ref(true);
const connections = ref([]); // Paginated results for table
const summary = ref({ bubbles: [], countryStats: [] }); // Aggregated results for map/cards
const search = ref("");
const selectedPorts = ref([]);
const selectedStates = ref([]);

const tableOptions = ref({ page: 1, itemsPerPage: 15 });
const totalItems = ref(0);

// Use a plain DOM id instead of a Vue ref to avoid Vue/Highcharts DOM conflict
const mapContainerId = `hc-map-${Date.now()}`;
let chartInstance = null;

const filteredConnections = computed(() => connections.value);

const mapConnections = computed(() => summary.value.bubbles);

// Aggregate connections by country for country-level coloring
const countryData = computed(() => {
  const map = {};
  for (const s of summary.value.countryStats) {
    const code = (s.country_code || "").toLowerCase();
    if (!code) continue;
    if (!map[code]) {
      map[code] = { code, country: s.country, count: 0 };
    }
    const count = Number(s.count || s.$extras?.count || 0);
    map[code].count += count;
  }
  return Object.values(map);
});

const localPorts = computed(() => {
  const ports = summary.value.countryStats
    .filter((s) => s.local_port)
    .map((s) => String(s.local_port));
  return [...new Set(ports)].sort((a, b) => Number(a) - Number(b));
});

const connectionStates = ref(["Active", "Inactive"]);

// Aggregate connections by country and port for the summary card
const countryPortData = computed(() => {
  const map = {};
  for (const s of summary.value.countryStats) {
    const country = s.country;
    if (!country) continue;
    const port = s.local_port || "Unknown";
    const countryCode = (s.country_code || "").toLowerCase();

    if (!map[country]) {
      map[country] = { country, countryCode, total: 0, ports: {} };
    }
    const count = Number(s.count || s.$extras?.count || 0);
    map[country].total += count;
    if (!map[country].ports[port]) {
      map[country].ports[port] = 0;
    }
    map[country].ports[port] += count;
  }

  return Object.values(map)
    .map((item) => {
      const allPorts = Object.entries(item.ports)
        .map(([port, count]) => ({
          port,
          count,
          isCommon: [80, 443, 22, 21, 3389, 3306, 5432, 27017].includes(
            parseInt(port),
          ),
        }))
        .sort((a, b) => {
          if (a.isCommon && !b.isCommon) return -1;
          if (!a.isCommon && b.isCommon) return 1;
          return b.count - a.count;
        });

      return {
        ...item,
        displayPorts: allPorts.slice(0, 5),
        othersCount: allPorts.slice(5).reduce((sum, p) => sum + p.count, 0),
        othersTotal: allPorts.length > 5 ? allPorts.length - 5 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
});

// Map bubbles from summary data
const bubbleData = computed(() => {
  return summary.value.bubbles.map((b) => ({
    lat: Number(b.latitude),
    lon: Number(b.longitude),
    z: Number(b.count || b.$extras?.count || 1),
    city: b.city || "Unknown",
    country: b.country || "Unknown",
    isp: b.isp || "Unknown",
  }));
});

const showMap = computed(() => mapConnections.value.length > 0);

const renderMap = () => {
  const el = document.getElementById(mapContainerId);
  if (!el) return;

  const bData = bubbleData.value;
  const cData = countryData.value;

  if (bData.length === 0) return;

  // Map country data to Highcharts format
  const countrySeriesData = cData.map((c) => ({
    "hc-key": c.code,
    value: c.count,
    name: c.country,
  }));

  const options = {
    chart: {
      map: worldTopo,
      backgroundColor: "#0d1117",
      style: {
        fontFamily: "'Inter', 'Outfit', sans-serif",
      },
      height: 480,
    },
    title: { text: null },
    subtitle: { text: null },
    credits: { enabled: false },
    accessibility: { enabled: false },

    mapNavigation: {
      enabled: true,
      enableMouseWheelZoom: true,
      buttonOptions: {
        theme: {
          fill: "rgba(255,255,255,0.06)",
          stroke: "rgba(255,255,255,0.12)",
          "stroke-width": 1,
          style: { color: "#ccc" },
          states: {
            hover: { fill: "rgba(255,255,255,0.15)" },
            select: { fill: "rgba(255,255,255,0.2)" },
          },
        },
        verticalAlign: "top",
      },
    },

    colorAxis: {
      min: 1,
      type: "logarithmic",
      stops: [
        [0, "rgba(100, 181, 246, 0.15)"],
        [0.3, "rgba(66, 165, 245, 0.3)"],
        [0.6, "rgba(33, 150, 243, 0.45)"],
        [1, "rgba(25, 118, 210, 0.65)"],
      ],
      labels: { style: { color: "#aaa", fontSize: "10px" } },
    },

    legend: {
      enabled: false,
    },

    tooltip: {
      useHTML: true,
      headerFormat: "",
      style: {
        fontSize: "12px",
      },
    },

    plotOptions: {
      map: {
        allAreas: true,
        nullColor: "rgba(255, 255, 255, 0.03)",
        borderColor: "rgba(255, 255, 255, 0.08)",
        borderWidth: 0.5,
        states: {
          hover: {
            color: "rgba(100, 181, 246, 0.25)",
            borderColor: "rgba(255,255,255,0.2)",
          },
        },
      },
      mapbubble: {
        minSize: 6,
        maxSize: 35,
        tooltip: {
          pointFormat:
            '<div style="padding:4px;">' +
            '<span style="font-weight:700;font-size:13px;color:#64B5F6;">{point.city}</span><br/>' +
            '<span style="color:#aaa;">{point.country}</span><br/>' +
            '<span style="color:#888;">ISP: {point.isp}</span><br/>' +
            '<span style="color:#fff;font-weight:600;">{point.z} connection(s)</span>' +
            "</div>",
        },
      },
    },

    series: [
      {
        // Base world map layer (choropleth by connection count)
        name: "Countries",
        data: countrySeriesData,
        joinBy: "hc-key",
        dataLabels: {
          enabled: true,
          format: "{point.name}\n{point.value}",
          style: {
            color: "#e0e0e0",
            fontSize: "10px",
            fontWeight: "600",
            textOutline: "1px rgba(0,0,0,0.7)",
          },
          // Only show labels for countries that have connection data
          filter: {
            property: "value",
            operator: ">",
            value: 0,
          },
        },
        tooltip: {
          pointFormat:
            '<span style="font-weight:600;">{point.name}</span>: <b>{point.value}</b> connection(s)',
        },
      },
      {
        // Bubble layer for individual locations
        type: "mapbubble",
        name: "Connections",
        data: bData,
        color: "rgba(100, 181, 246, 0.6)",
        marker: {
          fillColor: "rgba(100, 181, 246, 0.55)",
          fillOpacity: 0.6,
          lineWidth: 1.5,
          lineColor: "rgba(100, 181, 246, 0.9)",
        },
        states: {
          hover: {
            marker: {
              fillColor: "rgba(66, 165, 245, 0.85)",
              lineColor: "#fff",
            },
          },
        },
      },
    ],
  };

  // Destroy existing chart before re-rendering
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }

  chartInstance = Highcharts.mapChart(el, options);
};

onMounted(() => {
  on("connections.updated", (data) => {
    if (data.device_id !== device.value.id) return;

    // Check if we are in a state that should NOT be updated by global socket events
    const isFiltered =
      search.value ||
      selectedPorts.value.length > 0 ||
      selectedStates.value.length > 0;
    const isFirstPage = tableOptions.value.page === 1;

    // Only update if we are on the first page and no filters are applied
    // This ensures consistency between the table, the map, and the stats cards
    if (!isFiltered && isFirstPage) {
      summary.value = data.summary || { bubbles: [], countryStats: [] };
      const newConnections = Array.isArray(data) ? data : data.data || [];
      connections.value = newConnections;

      if (data.meta?.total !== undefined) {
        totalItems.value = data.meta.total;
      }
    }
  });
  join(`room:device:${device.value.id}`);
});

onUnmounted(() => {
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }
});

// When bubble data changes (e.g. from websocket update), re-render the map
watch(bubbleData, () => {
  // Small delay so the DOM for the map section is present (v-if may toggle it)
  setTimeout(() => renderMap(), 100);
});

let filterTimeout = null;
watch(
  [search, selectedPorts, selectedStates],
  () => {
    clearTimeout(filterTimeout);
    filterTimeout = setTimeout(() => {
      if (tableOptions.value.page === 1) {
        fetchConnections();
      } else {
        tableOptions.value.page = 1;
        // Setting page to 1 will trigger @update:options which calls fetchConnections
      }
    }, 400);
  },
  { deep: true },
);

let lastRequestId = 0;

const fetchConnections = async () => {
  const requestId = ++lastRequestId;
  loading.value = true;

  try {
    const params = {
      page: tableOptions.value.page,
      limit: tableOptions.value.itemsPerPage,
      search: search.value || undefined,
      ports: selectedPorts.value.length
        ? selectedPorts.value.join(",")
        : undefined,
      states: selectedStates.value.length
        ? selectedStates.value.join(",")
        : undefined,
    };
    const res = await axios.get(`/devices/${device.value.id}/active-users`, {
      params,
    });

    // Only update state if this is still the most recent request
    if (requestId !== lastRequestId) return;

    // In this project, axios is configured to return the response body (the envelope)
    // which already contains { status, data, meta }
    connections.value = res.data || [];
    summary.value = res.summary || { bubbles: [], countryStats: [] };
    totalItems.value = res.meta?.total || connections.value.length;
    // Render map after data loads and DOM updates
    nextTick(() => {
      setTimeout(() => renderMap(), 150);
    });
  } catch (err) {
    if (requestId === lastRequestId) {
      console.error("Failed to fetch connections:", err);
    }
  } finally {
    if (requestId === lastRequestId) {
      loading.value = false;
    }
  }
};

const headers = [
  { title: "Remote IP", key: "ip_address", align: "start" },
  { title: "Domain", key: "reverse_dns", align: "start" },
  { title: "Location", key: "location", align: "start" },
  { title: "ISP", key: "isp", align: "start" },
  { title: "Target (Local) Port", key: "local_port", align: "start" },

  { title: "Remote Port", key: "remote_port", align: "start" },
  { title: "Protocol", key: "protocol", align: "start", width: "80px" },
  { title: "Process", key: "process_name", align: "start" },
  { title: "State", key: "state", align: "center" },
  { title: "Last Activity", key: "last_access", align: "end" },
];

const getStateColor = (state) => {
  const s = String(state).toUpperCase();
  if (s === "ESTABLISHED" || s === "LISTEN") return "success";
  if (s.includes("WAIT")) return "warning";
  if (s.includes("CLOSE") || s.includes("FIN")) return "error";
  return "grey";
};
</script>

<template>
  <div>
    <!-- ─── Toolbar ────────────────────────────────────── -->
    <div class="connections-toolbar">
      <div class="d-flex flex-column" style="min-width: fit-content">
        <div class="d-flex align-center gap-2 mb-1">
          <span class="connections-toolbar__title">
            <v-icon size="15" class="mr-1">mdi-lan-connect</v-icon>
            Live Network Forensics
          </span>
          <v-chip
            size="x-small"
            color="primary"
            variant="flat"
            class="font-weight-black px-2"
          >
            {{ totalItems }} Total Connections
          </v-chip>
        </div>

        <span class="text-caption text-medium-emphasis">
          Real-time monitoring
        </span>
      </div>

      <div class="connections-toolbar__actions">
        <v-autocomplete
          v-model="selectedStates"
          :items="connectionStates"
          label="Filter by State"
          multiple
          chips
          closable-chips
          variant="solo-filled"
          density="compact"
          hide-details
          rounded="lg"
          flat
          class="port-select-field"
          prepend-inner-icon="mdi-shield-search"
        ></v-autocomplete>
        <v-combobox
          v-model="selectedPorts"
          :items="localPorts"
          label="Filter by Port"
          multiple
          chips
          closable-chips
          variant="solo-filled"
          density="compact"
          hide-details
          rounded="lg"
          flat
          class="port-select-field"
          prepend-inner-icon="mdi-lan-connect"
        ></v-combobox>

        <v-text-field
          v-model="search"
          prepend-inner-icon="mdi-magnify"
          placeholder="Filter..."
          variant="solo-filled"
          density="compact"
          hide-details
          rounded="lg"
          flat
          class="search-field"
        />

        <div class="d-flex gap-2">
          <v-btn
            variant="tonal"
            size="small"
            rounded="lg"
            :loading="loading"
            @click="fetchConnections"
          >
            <v-icon start size="13">mdi-refresh</v-icon>Refresh
          </v-btn>
          <v-btn
            variant="tonal"
            size="small"
            rounded="lg"
            :loading="isPolling"
            @click="pollNow"
            color="primary"
          >
            <v-icon start size="13">mdi-sync</v-icon>Poll
          </v-btn>
        </div>
      </div>
    </div>

    <!-- ─── table ──────────────────────────────────────── -->
    <div class="connections-card">
      <v-data-table-server
        :headers="headers"
        :items="filteredConnections"
        :items-length="totalItems"
        v-model:page="tableOptions.page"
        v-model:items-per-page="tableOptions.itemsPerPage"
        @update:options="fetchConnections"
        :loading="loading"
        hover
        density="comfortable"
        class="connections-table"
        no-data-text="No live connections detected on this device."
      >
        <template v-slot:item.ip_address="{ item }">
          <span class="mono font-weight-bold text-primary">{{
            item.ip_address
          }}</span>
        </template>

        <template v-slot:item.reverse_dns="{ item }">
          <span
            class="text-caption text-truncate d-inline-block"
            style="max-width: 180px"
          >
            {{ item.reverse_dns || "-" }}
          </span>
        </template>

        <template v-slot:item.location="{ item }">
          <div v-if="item.country" class="d-flex align-center">
            <v-icon size="14" color="secondary" class="mr-1"
              >mdi-map-marker</v-icon
            >
            <span class="text-caption font-weight-medium">
              {{ item.city }}, {{ item.country }}
            </span>
          </div>
          <span v-else class="text-caption text-disabled font-italic"
            >Internal / Private</span
          >
        </template>

        <template v-slot:item.isp="{ item }">
          <div class="d-flex align-center">
            <v-icon v-if="item.isp" size="14" color="grey" class="mr-1"
              >mdi-server-network</v-icon
            >
            <span
              class="text-caption text-truncate d-inline-block"
              style="max-width: 150px"
            >
              {{ item.isp || "-" }}
            </span>
          </div>
        </template>

        <template v-slot:item.local_port="{ item }">
          <div class="d-flex align-center">
            <v-chip
              size="x-small"
              variant="tonal"
              color="secondary"
              class="font-weight-bold mr-2"
            >
              {{ item.local_port }}
            </v-chip>
            <v-chip
              v-if="parseInt(item.local_port) === 443"
              size="x-small"
              color="success"
              variant="flat"
              class="font-weight-black"
              density="compact"
            >
              HTTPS
            </v-chip>
            <v-chip
              v-else-if="parseInt(item.local_port) === 80"
              size="x-small"
              color="warning"
              variant="flat"
              class="font-weight-black"
              density="compact"
            >
              HTTP
            </v-chip>
          </div>
        </template>

        <template v-slot:item.protocol="{ item }">
          <span class="text-caption font-weight-black text-uppercase">{{
            item.protocol
          }}</span>
        </template>

        <template v-slot:item.process_name="{ item }">
          <span class="text-body-2">{{ item.process_name || "unknown" }}</span>
        </template>

        <template v-slot:item.remote_port="{ item }">
          <v-chip size="x-small" variant="tonal" class="font-weight-bold">
            {{ item.remote_port }}
          </v-chip>
        </template>

        <template v-slot:item.state="{ item }">
          <v-chip
            :color="getStateColor(item.state)"
            size="x-small"
            variant="flat"
            class="font-weight-bold"
            rounded="sm"
          >
            {{ item.state }}
          </v-chip>
        </template>

        <template v-slot:item.last_access="{ item }">
          <span class="text-caption text-medium-emphasis">
            {{ formatRelativeTime(item.last_access) }}
          </span>
        </template>
      </v-data-table-server>
    </div>

    <!-- Security Alert -->
    <v-alert
      type="warning"
      variant="tonal"
      density="compact"
      class="mt-4 rounded-lg"
      icon="mdi-shield-search"
    >
      <div class="text-caption">
        Monitoring all network states including <b>LISTEN</b> and
        <b>ESTABLISHED</b>. Use the search bar to isolate activity on sensitive
        ports like 22 (SSH), 3389 (RDP), or 8080.
      </div>
    </v-alert>

    <!-- ─── Country Port Stats ────────────────────────── -->
    <div v-if="showMap" class="connections-card mt-6">
      <div class="map-toolbar">
        <v-icon size="16" class="mr-2" color="secondary">mdi-chart-pie</v-icon>
        <span class="map-toolbar__title">Connections by Country & Port</span>
      </div>
      <div class="pa-4 stats-container">
        <v-row>
          <v-col
            v-for="item in countryPortData"
            :key="item.country"
            cols="12"
            sm="6"
            md="4"
            lg="3"
          >
            <div
              class="pa-4 rounded-lg border d-flex flex-column h-100"
              style="
                background: rgba(var(--v-theme-on-surface), 0.02);
                border-color: rgba(var(--v-theme-on-surface), 0.08) !important;
              "
            >
              <div class="d-flex align-center justify-space-between mb-3">
                <div class="d-flex align-center gap-2">
                  <span
                    v-if="item.countryCode"
                    class="fi"
                    :class="`fi-${item.countryCode}`"
                    style="font-size: 1.2rem; border-radius: 2px"
                  ></span>
                  <span class="text-subtitle-2 font-weight-bold text-primary">{{
                    item.country
                  }}</span>
                </div>
                <v-chip
                  size="small"
                  color="primary"
                  variant="flat"
                  class="font-weight-black"
                  >{{ item.total }}</v-chip
                >
              </div>

              <v-divider class="mb-3" style="opacity: 0.1"></v-divider>

              <div class="d-flex flex-column gap-1 flex-grow-1">
                <div
                  v-for="p in item.displayPorts"
                  :key="p.port"
                  class="d-flex align-center justify-space-between pa-2 rounded-sm"
                  style="background: rgba(var(--v-theme-on-surface), 0.04)"
                >
                  <div class="d-flex align-center gap-2">
                    <v-icon
                      size="12"
                      :color="
                        parseInt(p.port) === 443
                          ? 'success'
                          : parseInt(p.port) === 80
                            ? 'warning'
                            : 'grey'
                      "
                      >mdi-lan-connect</v-icon
                    >
                    <span class="text-caption font-weight-medium">
                      {{
                        parseInt(p.port) === 443
                          ? "HTTPS (443)"
                          : parseInt(p.port) === 80
                            ? "HTTP (80)"
                            : `Port ${p.port}`
                      }}
                    </span>
                  </div>
                  <span class="text-caption font-weight-black">{{
                    p.count
                  }}</span>
                </div>

                <div
                  v-if="item.othersTotal > 0"
                  class="mt-2 pt-2 border-top text-center"
                  style="
                    border-top: 1px dashed rgba(var(--v-theme-on-surface), 0.1) !important;
                  "
                >
                  <span class="text-caption text-medium-emphasis">
                    + {{ item.othersTotal }} more ports
                  </span>
                  <div
                    class="text-caption text-disabled"
                    style="font-size: 0.65rem !important"
                  >
                    ({{ item.othersCount }} total connections)
                  </div>
                </div>
              </div>
            </div>
          </v-col>
        </v-row>
      </div>
    </div>

    <!-- ─── Highcharts World Map ───────────────────────── -->
    <div v-if="showMap" class="connections-map-container mt-6">
      <div class="map-toolbar">
        <v-icon size="16" class="mr-2" color="primary">mdi-earth</v-icon>
        <span class="map-toolbar__title">Global Traffic Map</span>
        <v-spacer />
        <span class="text-caption text-medium-emphasis">
          {{ mapConnections.length }} geo-located connections &middot;
          {{ countryData.length }} countries
        </span>
      </div>
      <!-- 
        IMPORTANT: The inner div uses a raw id, NOT a Vue ref.
        Highcharts replaces the container's innerHTML which breaks 
        Vue's virtual DOM tracking if it's tracked via ref.
      -->
      <div class="map-card">
        <div :id="mapContainerId" class="highcharts-map-slot"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.connections-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 16px;
}
.connections-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.search-field {
  flex: 1;
  max-width: 300px;
  min-width: 160px;
}
.port-select-field {
  flex: 1;
  max-width: 260px;
  min-width: 150px;
}

@media (max-width: 960px) {
  .connections-toolbar {
    flex-direction: column;
    align-items: flex-start;
  }
  .connections-toolbar__actions {
    width: 100%;
    flex-direction: column;
  }
  .search-field,
  .port-select-field {
    width: 100%;
  }
  .connections-toolbar__actions > div {
    width: 100%;
    justify-content: flex-end;
  }
}

.connections-toolbar__title {
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
}

.connections-card {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 12px;
  overflow-x: auto;
}

.connections-table :deep(thead) {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.connections-table :deep(th) {
  font-size: 0.72rem !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.05em !important;
  color: rgba(var(--v-theme-on-surface), 0.5) !important;
}

.mono {
  font-family: "JetBrains Mono", "Fira Code", monospace;
  font-size: 0.85rem;
}

.gap-2 {
  gap: 8px;
}

/* Map Styling */
.connections-map-container {
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.map-toolbar {
  padding: 12px 16px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  display: flex;
  align-items: center;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.map-toolbar__title {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.map-card {
  background: #0d1117;
  padding: 0;
}

.highcharts-map-slot {
  width: 100%;
  height: 480px;
}

/* Highcharts dark theme overrides */
:deep(.highcharts-background) {
  fill: #0d1117;
}

:deep(.highcharts-map-navigation) {
  fill: rgba(255, 255, 255, 0.06);
}

:deep(.highcharts-tooltip-box) {
  fill: rgba(13, 17, 23, 0.92);
  stroke: rgba(100, 181, 246, 0.3);
}

.stats-container {
  overflow-x: hidden;
}
</style>

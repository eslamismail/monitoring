<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import moment from "moment";
import { useRoute, useRouter } from "vue-router";
import { useTheme } from "vuetify";
import { incidentService } from "@api";
import { formatDateTime, formatTimeOnly } from "@utils/format";

const route = useRoute();
const router = useRouter();
const theme = useTheme();

const isDark = computed(() => theme.global.current.value.dark);

const incidentId = computed(() => {
  const id = route.params.id;
  return id ? parseInt(id as string) : null;
});

const loading = ref(false);
const error = ref<string | null>(null);
const rawData = ref<any>(null);
const searchQuery = ref("");
const showDeepDiscovery = ref(false);
const activePanels = ref<number[]>([0, 1, 2]);

const fetchData = async () => {
  if (!incidentId.value) return;
  loading.value = true;
  error.value = null;
  try {
    rawData.value = await incidentService.getForensic(incidentId.value);
  } catch (err: any) {
    console.error("Failed to fetch forensic data:", err);
    error.value =
      err.response?.data?.message || "Failed to load forensic report";
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchData();
});

// --- Data Normalization Engine ---

const parsedProcesses = computed((): any[] => {
  const source = rawData.value?.system_diagnostics?.processes;
  if (!source) return [];

  // 1. If it's already an array (usually from WinRM/JSON)
  if (Array.isArray(source)) return source;

  // 2. If it's a CSV string (from Tasklist / Windows Local)
  if (typeof source === "string" && source.includes('"')) {
    const lines = source.trim().split(/\r?\n/);
    if (lines.length < 2) return [];

    const headers = lines[0].split(",").map((h) => h.replace(/"/g, ""));
    return lines.slice(1).map((line) => {
      const values = line.split('","').map((v) => v.replace(/"/g, ""));
      const obj: any = {};
      headers.forEach((h, i) => {
        obj[h] = values[i];
      });

      // Normalize memory
      let memStr = obj["Mem Usage"] || "0";
      let memMB = parseInt(memStr.replace(/[^0-9]/g, "")) / 1024;

      return {
        process_id: obj["PID"],
        name: obj["Image Name"],
        memory_mb: Math.round(memMB * 100) / 100,
        status: obj["Status"],
        command_line:
          obj["Window Title"] !== "N/A"
            ? obj["Window Title"]
            : obj["User Name"],
      };
    });
  }

  // 3. If it's a linux-style string (ps aux)
  if (typeof source === "string") {
    const lines = source.trim().split("\n");
    return lines.slice(1).map((line) => {
      const parts = line.trim().split(/\s+/);
      return {
        process_id: parts[1],
        name: parts[10] || parts[0],
        memory_mb: parseFloat(parts[3] || "0"),
        command_line: parts.slice(10).join(" "),
      };
    });
  }

  // 4. Robust normalization for mixed-case objects
  if (typeof source === "object") {
    const list = Array.isArray(source) ? source : [source];
    return list.map((p) => ({
      process_id: p.process_id || p.ProcessId || p.pid || p.PID || "0",
      name: p.name || p.Name || p.ImageName || "Unknown",
      memory_mb: p.memory_mb || p.MemoryMB || p.memory || 0,
      command_line:
        p.command_line || p.CommandLine || p.WindowTitle || p.UserName || "N/A",
      status: p.status || p.Status || "running",
    }));
  }

  return [];
});

const parsedLogs = computed(() => {
  const logs =
    rawData.value?.system_diagnostics?.system_logs ||
    rawData.value?.system_diagnostics?.logs ||
    [];
  if (Array.isArray(logs)) {
    return logs.map((log) => ({
      message: log.message || log.Message || "",
      level_display_name:
        log.level_display_name || log.LevelDisplayName || "Info",
      time_created: log.time_created || log.TimeCreated || moment().toDate(),
      id: log.id || log.Id || 0,
    }));
  }

  if (typeof logs === "string") {
    return logs.split("\n").map((line) => ({
      message: line,
      level_display_name: "Info",
      time_created: moment().toDate(),
    }));
  }

  return [];
});

const filteredLogs = computed(() => {
  return parsedLogs.value.filter((log: any) => {
    const level = (
      log.level_display_name ||
      log.LevelDisplayName ||
      ""
    ).toLowerCase();
    const msg = (log.message || log.Message || "").toLowerCase();
    return (
      level.includes("error") ||
      level.includes("warning") ||
      level.includes("critical") ||
      msg.includes("fail") ||
      msg.includes("error") ||
      msg.includes("exception")
    );
  });
});

const reconstructionError = computed(
  () => rawData.value?.ai_context?.reconstruction_error || 0,
);
const anomalyScore = computed(
  () => rawData.value?.ai_context?.anomaly_score || 0,
);

const isCritical = computed(
  () => reconstructionError.value > 1000 || anomalyScore.value > 0.8,
);

const connections = computed(() => {
  const conn =
    rawData.value?.system_diagnostics?.active_connections ||
    rawData.value?.system_diagnostics?.network ||
    [];
  if (Array.isArray(conn)) {
    return conn.map((c) => ({
      local_address: c.local_address || c.LocalAddress || "",
      local_port: c.local_port || c.LocalPort || 0,
      remote_address: c.remote_address || c.RemoteAddress || "",
      remote_port: c.remote_port || c.RemotePort || 0,
      state: c.state || c.State || "ESTABLISHED",
    }));
  }
  return [];
});

const topRemoteIPs = computed(() => {
  const counts: Record<string, number> = {};
  connections.value.forEach((conn: any) => {
    const ip =
      conn.remote_address ||
      conn.RemoteAddress ||
      (typeof conn === "string" ? conn.split(/\s+/)[4] : null);
    if (ip && ip !== "0.0.0.0" && ip !== "::" && !ip.startsWith("127.")) {
      const cleanIp = ip.split(":")[0];
      counts[cleanIp] = (counts[cleanIp] || 0) + 1;
    }
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
});

const getSeverityColor = (re: number) => {
  if (re > 5000) return "#f87171"; // Soft Coral
  if (re > 1000) return "#fbbf24"; // Soft Amber
  return "#4fd1c5"; // Soft Teal
};

const getLogColor = (level: string) => {
  const l = level?.toLowerCase();
  if (l?.includes("error") || l?.includes("critical")) return "#f87171";
  if (l?.includes("warning")) return "#fbbf24";
  return "#4fd1c5";
};

const copyToClipboard = () => {
  if (!rawData.value) return;
  navigator.clipboard.writeText(JSON.stringify(rawData.value, null, 2));
  // In a real app we'd show a snackbar here
};

const flattenObject = (obj: any, prefix = ""): any[] => {
  let results: any[] = [];
  for (const key in obj) {
    const value = obj[key];
    const newPrefix = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      results = results.concat(flattenObject(value, newPrefix));
    } else {
      results.push({ key: newPrefix, value });
    }
  }
  return results;
};

const discoveredData = computed(() => {
  if (!rawData.value) return [];
  const flattened = flattenObject(rawData.value);
  if (!searchQuery.value) return flattened;

  const q = searchQuery.value.toLowerCase();
  return flattened.filter(
    (item) =>
      item.key.toLowerCase().includes(q) ||
      String(item.value).toLowerCase().includes(q),
  );
});

const isStandardKey = (key: string) => {
  const standardPrefixes = [
    "system_diagnostics",
    "ai_context",
    "device_name",
    "timestamp",
    "incident_id",
  ];
  return standardPrefixes.some((p) => key.startsWith(p));
};

const formatValue = (val: any) => {
  if (val === null) return "NULL";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  if (typeof val === "number") {
    if (val > 1000000000) return (val / 1073741824).toFixed(2) + " GB";
    if (val > 1000000) return (val / 1048576).toFixed(2) + " MB";
    if (val > 1000) return val.toLocaleString();
    return val;
  }
  if (typeof val === "string") {
    if (val.length > 200) return val.substring(0, 200) + "...";
    return val;
  }
  return val;
};

const getFriendlyLabel = (key: string) => {
  const lastPart = key.split(".").pop() || key;
  return lastPart
    .replace(/_/g, " ")
    .replace(/([A-Z])/g, " $1")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
};

const getIconForKey = (key: string) => {
  const k = key.toLowerCase();
  if (k.includes("cpu")) return "mdi-cpu-64-bit";
  if (k.includes("mem") || k.includes("ram")) return "mdi-memory";
  if (k.includes("disk") || k.includes("drive") || k.includes("storage"))
    return "mdi-harddisk";
  if (k.includes("net") || k.includes("ip") || k.includes("addr"))
    return "mdi-lan";
  if (k.includes("proc") || k.includes("task")) return "mdi-application-cog";
  if (k.includes("time") || k.includes("date") || k.includes("at"))
    return "mdi-clock-outline";
  if (k.includes("err") || k.includes("fail") || k.includes("warn"))
    return "mdi-alert-circle-outline";
  if (k.includes("ai") || k.includes("anomaly") || k.includes("neural"))
    return "mdi-brain";
  return "mdi-record-circle-outline";
};

const getValueColor = (val: any) => {
  if (val === null) return "text-disabled";
  if (typeof val === "boolean") return val ? "text-success" : "text-error";
  if (typeof val === "number") return "text-primary";
  if (typeof val === "string") {
    if (val.startsWith("http")) return "text-info";
    return "text-main";
  }
  return "text-main";
};

const groupedDiscoveredData = computed(() => {
  const data = discoveredData.value;
  const groups: Record<string, any[]> = {};

  data.forEach((item) => {
    const parts = item.key.split(".");
    const groupName = parts.length > 1 ? parts[0] : "general_context";
    const friendlyGroup = groupName
      .replace(/_/g, " ")
      .replace(/^\w/, (c: string) => c.toUpperCase());

    if (!groups[friendlyGroup]) groups[friendlyGroup] = [];
    groups[friendlyGroup].push(item);
  });

  return Object.entries(groups).map(([name, items]) => ({
    name,
    items,
    isStandard: items.every((i) => isStandardKey(i.key)),
  }));
});
</script>

<template>
  <div class="forensic-dashboard" :class="{ 'theme--light': !isDark }">
    <!-- Cyber Header -->
    <v-app-bar
      :color="isDark ? 'transparent' : 'white'"
      flat
      class="cyber-header border-b"
    >
      <template v-slot:prepend>
        <v-btn
          icon
          color="primary"
          variant="tonal"
          @click="router.back()"
          class="mr-2"
        >
          <v-icon>mdi-chevron-left</v-icon>
        </v-btn>
      </template>

      <v-toolbar-title class="d-flex align-center">
        <div class="glitch-wrapper mr-4">
          <span class="text-h6 font-weight-black tracking-widest cyber-text"
            >FORENSIC_KERNEL_v1.0</span
          >
        </div>
        <v-chip
          size="small"
          variant="outlined"
          color="primary"
          class="font-mono"
        >
          ID: {{ incidentId }}
        </v-chip>
      </v-toolbar-title>

      <v-spacer></v-spacer>

      <div class="d-flex align-center">
        <div class="text-right mr-4 d-none d-sm-block">
          <div class="text-caption text-disabled font-mono uppercase">
            System Node
          </div>
          <div class="text-body-2 font-weight-bold">
            {{ rawData?.device_name || "Detecting..." }}
          </div>
        </div>
        <v-btn
          icon
          @click="fetchData"
          :loading="loading"
          color="primary"
          variant="text"
        >
          <v-icon>mdi-sync</v-icon>
        </v-btn>
        <v-btn icon @click="copyToClipboard" color="primary" variant="text">
          <v-icon>mdi-content-copy</v-icon>
          <v-tooltip activator="parent" location="bottom"
            >Copy Raw JSON</v-tooltip
          >
        </v-btn>
      </div>
    </v-app-bar>

    <div class="dashboard-content pa-6 pt-10">
      <div v-if="loading" class="pa-6">
        <v-row>
          <v-col cols="12" md="4">
            <v-skeleton-loader
              type="card"
              class="bg-transparent mb-6"
              height="300"
            ></v-skeleton-loader>
          </v-col>
          <v-col cols="12" md="8">
            <v-row>
              <v-col cols="6"
                ><v-skeleton-loader
                  type="card"
                  class="bg-transparent mb-4"
                ></v-skeleton-loader
              ></v-col>
              <v-col cols="6"
                ><v-skeleton-loader
                  type="card"
                  class="bg-transparent mb-4"
                ></v-skeleton-loader
              ></v-col>
              <v-col cols="12"
                ><v-skeleton-loader
                  type="card"
                  class="bg-transparent"
                ></v-skeleton-loader
              ></v-col>
            </v-row>
          </v-col>
          <v-col cols="12">
            <v-skeleton-loader
              type="article"
              class="bg-transparent mt-6"
            ></v-skeleton-loader>
            <v-skeleton-loader
              type="table"
              class="bg-transparent mt-6"
            ></v-skeleton-loader>
          </v-col>
        </v-row>
      </div>

      <v-container v-else-if="rawData" fluid class="pa-0">
        <!-- AI Intelligence Layer -->
        <v-row>
          <v-col cols="12" md="4">
            <v-card class="cyber-card ai-summary h-100">
              <div
                class="card-glow"
                :style="{ background: getSeverityColor(reconstructionError) }"
              ></div>
              <v-card-text
                class="d-flex flex-column align-center justify-center py-8"
              >
                <div class="gauge-container mb-4">
                  <v-progress-circular
                    :model-value="
                      Math.min(100, (reconstructionError / 10000) * 100)
                    "
                    :size="160"
                    :width="12"
                    :color="getSeverityColor(reconstructionError)"
                    :bg-color="isDark ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.05)'"
                  >
                    <div class="text-center">
                      <div class="text-h4 font-weight-black">
                        {{ Math.round(reconstructionError) }}
                      </div>
                      <div class="text-caption font-mono">REC_ERR</div>
                    </div>
                  </v-progress-circular>
                </div>
                <div
                  class="text-h6 font-weight-bold uppercase tracking-widest mb-1"
                >
                  Anomaly Depth
                </div>
                <v-chip
                  :color="isCritical ? 'error' : 'success'"
                  size="small"
                  class="font-mono uppercase px-4"
                  variant="flat"
                >
                  {{ isCritical ? "CRITICAL_RISK" : "STABLE_NODE" }}
                </v-chip>
              </v-card-text>
            </v-card>
          </v-col>

          <v-col cols="12" md="8">
            <v-row>
              <v-col cols="12" sm="6">
                <v-card class="cyber-card stat-card">
                  <v-card-text>
                    <div class="d-flex justify-space-between align-start">
                      <div>
                        <div
                          class="text-caption text-disabled font-mono uppercase mb-1"
                        >
                          Anomaly Factor
                        </div>
                        <div class="text-h4 font-weight-black color-cyan">
                          {{ (anomalyScore * 100).toFixed(2) }}%
                        </div>
                      </div>
                      <v-icon color="cyan" size="32">mdi-brain-cog</v-icon>
                    </div>
                    <v-progress-linear
                      :model-value="anomalyScore * 100"
                      color="cyan"
                      height="4"
                      class="mt-4 rounded"
                    ></v-progress-linear>
                  </v-card-text>
                </v-card>
              </v-col>
              <v-col cols="12" sm="6">
                <v-card class="cyber-card stat-card">
                  <v-card-text>
                    <div class="d-flex justify-space-between align-start">
                      <div>
                        <div
                          class="text-caption text-disabled font-mono uppercase mb-1"
                        >
                          Forensic Source
                        </div>
                        <div class="text-h5 font-weight-black text-white">
                          {{ rawData.system_diagnostics?.source || "Generic" }}
                        </div>
                      </div>
                      <v-icon color="primary" size="32"
                        >mdi-database-eye</v-icon
                      >
                    </div>
                    <div class="text-caption font-mono text-disabled mt-4">
                      Captured:
                      {{ formatDateTime(rawData.timestamp) }}
                    </div>
                  </v-card-text>
                </v-card>
              </v-col>
              <v-col cols="12">
                <v-card class="cyber-card network-mini">
                  <v-card-text class="d-flex align-center">
                    <div class="mr-6">
                      <div
                        class="text-caption text-disabled font-mono uppercase"
                      >
                        Network Sockets
                      </div>
                      <div class="text-h4 font-weight-black color-amber">
                        {{ connections.length }}
                      </div>
                    </div>
                    <v-divider vertical class="mx-4" color="white"></v-divider>
                    <div class="flex-grow-1 ml-4 overflow-hidden">
                      <div
                        class="text-caption text-disabled font-mono uppercase mb-2"
                      >
                        High-Traffic Inbound IPs
                      </div>
                      <div class="d-flex gap-2 flex-wrap">
                        <v-chip
                          v-for="[ip, hits] in topRemoteIPs"
                          :key="ip"
                          size="x-small"
                          variant="tonal"
                          color="amber"
                          class="font-mono"
                        >
                          {{ ip }} ({{ hits }})
                        </v-chip>
                        <span
                          v-if="topRemoteIPs.length === 0"
                          class="text-caption text-disabled"
                          >No external traffic detected</span
                        >
                      </div>
                    </div>
                  </v-card-text>
                </v-card>
              </v-col>
            </v-row>
          </v-col>
        </v-row>

        <!-- EXPLAIER ENGINE / HUMAN ANALYSIS -->
        <v-row class="mt-6" v-if="rawData.treatment">
          <v-col cols="12">
            <v-card class="cyber-card analysis-card">
              <div class="card-glow" style="background: #4fd1c5"></div>
              <v-card-title class="d-flex align-center py-4 px-6 border-b">
                <v-icon color="primary" class="mr-3">mdi-creation</v-icon>
                <span
                  class="text-subtitle-1 font-weight-black tracking-widest uppercase"
                  >THE_EXPLAINER_ENGINE_v2.0</span
                >
                <v-spacer></v-spacer>
                <v-chip
                  size="x-small"
                  color="primary"
                  variant="outlined"
                  class="font-mono"
                  >INTELLIGENCE_LAYER_ACTIVE</v-chip
                >
              </v-card-title>

              <v-card-text class="pa-6">
                <!-- Critical Alerts Banner -->
                <div
                  v-if="rawData.treatment.critical_alerts?.length"
                  class="mb-6"
                >
                  <div
                    v-for="(alert, idx) in rawData.treatment.critical_alerts"
                    :key="idx"
                    class="critical-alert-banner pa-3 mb-2 rounded d-flex align-center"
                  >
                    <v-icon color="error" class="mr-3"
                      >mdi-alert-decagram</v-icon
                    >
                    <span class="font-weight-bold text-error">{{ alert }}</span>
                  </div>
                </div>

                <v-row>
                  <!-- Left Column: Core Analysis & Recommendations -->
                  <v-col cols="12" md="7">
                    <div class="analysis-section-title mb-4">
                      <v-icon size="small" class="mr-2">mdi-text-search</v-icon>
                      ROOT_CAUSE_ANALYSIS
                    </div>
                    <div
                      class="analysis-text-box pa-4 rounded mb-6 font-mono text-body-2"
                    >
                      {{ rawData.treatment.root_cause_analysis }}
                    </div>

                    <div class="analysis-section-title mb-4">
                      <v-icon size="small" class="mr-2"
                        >mdi-playlist-check</v-icon
                      >
                      FINAL_RECOMMENDATIONS
                    </div>
                    <div class="recommendations-box pa-4 rounded">
                      <div
                        v-for="(
                          rec, idx
                        ) in rawData.treatment.final_recommendation?.split(
                          '\n',
                        )"
                        :key="idx"
                        class="d-flex mb-2"
                      >
                        <v-icon size="16" color="primary" class="mr-2 mt-1"
                          >mdi-arrow-right-circle</v-icon
                        >
                        <div class="text-body-2 font-mono">{{ rec }}</div>
                      </div>
                    </div>
                  </v-col>

                  <!-- Right Column: Resource Summary & Validity -->
                  <v-col cols="12" md="5">
                    <div class="analysis-section-title mb-4">
                      <v-icon size="small" class="mr-2">mdi-chart-donut</v-icon>
                      RESOURCE_INTELLIGENCE
                    </div>
                    <v-list class="bg-transparent pa-0">
                      <v-list-item class="px-0 py-1">
                        <template v-slot:prepend>
                          <v-icon size="small" color="disabled" class="mr-3"
                            >mdi-memory</v-icon
                          >
                        </template>
                        <div class="d-flex flex-column">
                          <span class="text-caption text-disabled font-mono"
                            >Total Measured RAM</span
                          >
                          <span class="text-body-2 font-weight-bold"
                            >{{
                              rawData.treatment.resource_summary
                                .total_ram_usage_mb
                            }}
                            MB</span
                          >
                        </div>
                      </v-list-item>

                      <v-list-item class="px-0 py-1">
                        <template v-slot:prepend>
                          <v-icon size="small" color="disabled" class="mr-3"
                            >mdi-compress</v-icon
                          >
                        </template>
                        <div class="d-flex flex-column">
                          <span class="text-caption text-disabled font-mono"
                            >Memory Compression</span
                          >
                          <span
                            class="text-body-2 font-weight-bold"
                            :class="
                              rawData.treatment.resource_summary
                                .memory_compression_mb > 1024
                                ? 'text-error'
                                : ''
                            "
                          >
                            {{
                              rawData.treatment.resource_summary
                                .memory_compression_mb
                            }}
                            MB
                          </span>
                        </div>
                      </v-list-item>

                      <v-list-item class="px-0 py-1">
                        <template v-slot:prepend>
                          <v-icon size="small" color="disabled" class="mr-3"
                            >mdi-application-browser</v-icon
                          >
                        </template>
                        <div class="d-flex flex-column">
                          <span class="text-caption text-disabled font-mono"
                            >Browsers Load (Chrome/Edge)</span
                          >
                          <span class="text-body-2 font-weight-bold">
                            {{
                              rawData.treatment.resource_summary
                                .browser_usage_mb
                            }}
                            MB ({{
                              rawData.treatment.resource_summary
                                .browser_percentage
                            }})
                          </span>
                        </div>
                      </v-list-item>
                    </v-list>

                    <v-divider class="my-4" style="opacity: 0.1"></v-divider>

                    <div class="analysis-section-title mb-4">
                      <v-icon size="small" class="mr-2">mdi-brain-sync</v-icon>
                      AI_VALIDITY_ASSESSMENT
                    </div>
                    <div
                      class="validity-box pa-3 rounded mb-2 border border-opacity-10"
                    >
                      <div class="text-caption text-disabled font-mono mb-1">
                        RECONSTRUCTION_LINKAGE
                      </div>
                      <div
                        class="text-body-2 font-mono"
                        style="font-size: 11px"
                      >
                        {{ rawData.treatment.ai_validity.analysis_linkage }}
                      </div>
                    </div>

                    <v-chip
                      size="small"
                      :color="
                        rawData.treatment.ai_validity.retrain_recommendation.startsWith(
                          'Yes',
                        )
                          ? 'amber'
                          : 'success'
                      "
                      variant="tonal"
                      class="w-100 mt-2 font-mono"
                    >
                      RETRAIN_REQUIRED:
                      {{ rawData.treatment.ai_validity.retrain_recommendation }}
                    </v-chip>
                  </v-col>
                </v-row>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <!-- Dynamic Diagnostics Layer -->
        <v-row class="mt-4">
          <v-col cols="12" lg="7">
            <v-card class="cyber-card process-matrix h-100">
              <v-card-title class="d-flex align-center py-4 px-6 border-b">
                <v-icon color="primary" start>mdi-matrix</v-icon>
                <span
                  class="text-subtitle-1 font-weight-black tracking-widest uppercase"
                  >Process Consumption Matrix</span
                >
                <v-spacer></v-spacer>
                <div class="text-caption text-disabled font-mono">
                  Normalizing CSV...
                </div>
              </v-card-title>

              <div class="matrix-table-wrapper">
                <v-table density="compact" class="cyber-table">
                  <thead>
                    <tr>
                      <th class="font-mono">PID</th>
                      <th class="font-mono">MODULE</th>
                      <th class="font-mono">PRESSURE</th>
                      <th class="font-mono text-right">METADATA</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="proc in parsedProcesses"
                      :key="proc.process_id"
                      class="matrix-row"
                    >
                      <td class="font-mono text-primary">
                        {{ proc.process_id }}
                      </td>
                      <td class="font-weight-bold text-white">
                        {{ proc.name }}
                      </td>
                      <td>
                        <div class="d-flex align-center">
                          <span
                            class="mr-2 font-mono text-caption"
                            :class="proc.memory_mb > 500 ? 'text-error' : ''"
                            >{{ proc.memory_mb }}MB</span
                          >
                          <v-progress-linear
                            :model-value="
                              Math.min(100, (proc.memory_mb / 2000) * 100)
                            "
                            :color="proc.memory_mb > 500 ? 'error' : 'primary'"
                            height="4"
                            class="rounded-pill"
                            style="width: 60px"
                          ></v-progress-linear>
                        </div>
                      </td>
                      <td class="text-right">
                        <span
                          class="text-truncate d-inline-block text-caption text-disabled"
                          style="max-width: 150px"
                        >
                          {{
                            proc.command_line || proc.status || "CORE_SYSTEM"
                          }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </v-card>
          </v-col>

          <v-col cols="12" lg="5">
            <v-card class="cyber-card logs-stream h-100">
              <v-card-title
                class="d-flex align-center py-4 px-6 border-b bg-logs-header"
              >
                <v-icon color="error" class="pulse-red" start
                  >mdi-access-point</v-icon
                >
                <span
                  class="text-subtitle-1 font-weight-black tracking-widest uppercase"
                  >CRITICAL_EVENT_FLUX ({{ filteredLogs.length }})</span
                >
              </v-card-title>

              <v-card-text class="pa-0 stream-content">
                <div
                  v-for="(log, idx) in filteredLogs"
                  :key="idx"
                  class="log-entry px-4 py-3 border-b"
                >
                  <div class="d-flex justify-space-between align-center mb-1">
                    <span
                      class="font-mono text-uppercase text-caption font-weight-black"
                      :style="{ color: getLogColor(log.level_display_name) }"
                    >
                      [{{ log.level_display_name || "WARNING" }}]
                    </span>
                    <span class="text-caption text-primary font-mono mr-3">
                      {{ formatTimeOnly(log.time_created) }}
                    </span>
                  </div>
                  <div class="text-body-2 font-mono log-message">
                    {{ log.message }}
                  </div>
                </div>
                <div v-if="filteredLogs.length === 0" class="pa-10 text-center">
                  <v-icon size="48" color="disabled" class="mb-4"
                    >mdi-shield-check-outline</v-icon
                  >
                  <div
                    class="text-caption text-disabled uppercase tracking-widest font-mono"
                  >
                    No integrity breaches found in log slice
                  </div>
                </div>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <!-- Discovery & Deep Dive Layer -->
        <v-row class="mt-8">
          <v-col cols="12">
            <v-card class="cyber-card discovery-explorer">
              <v-card-title class="d-flex align-center py-4 px-6 border-b">
                <v-icon color="cyan" start>mdi-magnify-expand</v-icon>
                <span
                  class="text-subtitle-1 font-weight-black tracking-widest uppercase"
                >
                  DEEP_DISCOVERY_ENGINE
                </span>
                <v-spacer></v-spacer>
                <v-text-field
                  v-model="searchQuery"
                  prepend-inner-icon="mdi-magnify"
                  label="Search Matrix..."
                  variant="outlined"
                  density="compact"
                  hide-details
                  class="search-input mr-4"
                  style="max-width: 300px"
                ></v-text-field>
                <v-btn
                  variant="tonal"
                  color="cyan"
                  @click="showDeepDiscovery = !showDeepDiscovery"
                >
                  {{ showDeepDiscovery ? "Collapse" : "Expand All" }}
                </v-btn>
              </v-card-title>

              <v-card-text class="pa-0">
                <v-expansion-panels
                  v-model="activePanels"
                  multiple
                  variant="accordion"
                  class="cyber-panels"
                >
                  <v-expansion-panel
                    v-for="group in groupedDiscoveredData"
                    :key="group.name"
                    class="group-panel"
                    v-show="showDeepDiscovery || !group.isStandard"
                  >
                    <v-expansion-panel-title class="py-4 px-6">
                      <v-icon
                        :color="group.isStandard ? 'disabled' : 'cyan'"
                        class="mr-3"
                      >
                        {{ group.isStandard ? "mdi-database" : "mdi-brain" }}
                      </v-icon>
                      <span class="font-mono text-uppercase tracking-widest">{{
                        group.name
                      }}</span>
                      <v-spacer></v-spacer>
                      <v-chip
                        size="x-small"
                        variant="outlined"
                        class="font-mono opacity-50"
                      >
                        {{ group.items.length }} ENTRIES
                      </v-chip>
                    </v-expansion-panel-title>

                    <v-expansion-panel-text class="pa-0">
                      <v-table
                        density="compact"
                        class="cyber-table explorer-table"
                      >
                        <thead>
                          <tr>
                            <th class="font-mono" style="width: 35%">
                              PROPERTY
                            </th>
                            <th class="font-mono">INTELLIGENCE_VALUE</th>
                            <th class="font-mono text-right">METRICS</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr
                            v-for="item in group.items"
                            :key="item.key"
                            class="explorer-row"
                          >
                            <td class="font-mono path-cell pt-4">
                              <div class="d-flex align-center">
                                <v-icon size="14" class="mr-2 opacity-30">{{
                                  getIconForKey(item.key)
                                }}</v-icon>
                                {{ getFriendlyLabel(item.key) }}
                              </div>
                              <div class="text-tiny opacity-20 font-mono mt-1">
                                {{ item.key }}
                              </div>
                            </td>
                            <td class="value-cell font-mono">
                              <span
                                :class="getValueColor(item.value)"
                                class="font-weight-bold"
                              >
                                {{ formatValue(item.value) }}
                              </span>
                            </td>
                            <td class="text-right">
                              <div class="d-flex justify-end gap-1">
                                <v-chip
                                  v-if="!isStandardKey(item.key)"
                                  size="x-small"
                                  color="cyan"
                                  variant="tonal"
                                  class="font-mono"
                                >
                                  DISCOVERY
                                </v-chip>
                                <v-chip
                                  v-if="
                                    typeof item.value === 'number' &&
                                    item.value > 1000
                                  "
                                  size="x-small"
                                  color="amber"
                                  variant="outlined"
                                  class="font-mono"
                                >
                                  STRESS
                                </v-chip>
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </v-table>
                    </v-expansion-panel-text>
                  </v-expansion-panel>
                </v-expansion-panels>

                <div
                  v-if="groupedDiscoveredData.length === 0"
                  class="pa-10 text-center text-disabled font-mono"
                >
                  NO_DATA_MATCHES_QUERY
                </div>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-container>
    </div>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700;800&display=swap");

.forensic-dashboard {
  background: radial-gradient(
    circle at 50% 50%,
    var(--bg-start),
    var(--bg-end)
  ) !important;
  color: var(--text-main);
  min-height: 100vh;
  font-family: "JetBrains Mono", monospace;
  position: relative;
  overflow-x: hidden;
  --bg-start: #0f172a;
  --bg-end: #020617;
  --text-main: #f1f5f9;
  --card-bg: rgba(30, 41, 59, 0.7);
  --border-color: rgba(255, 255, 255, 0.08);
  --header-bg: rgba(15, 23, 42, 0.9);
  --text-dim: #94a3b8;
}

.forensic-dashboard.theme--light {
  --bg-start: #f8fafc;
  --bg-end: #f1f5f9;
  --text-main: #0f172a;
  --text-dim: #475569;
  --card-bg: rgba(255, 255, 255, 0.8);
  --border-color: rgba(0, 0, 0, 0.1);
  --header-bg: rgba(255, 255, 255, 0.95);
}

.forensic-dashboard::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-image:
    linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.25) 50%),
    linear-gradient(
      90deg,
      rgba(255, 0, 0, 0.06),
      rgba(0, 255, 0, 0.02),
      rgba(0, 0, 255, 0.06)
    );
  background-size:
    100% 2px,
    3px 100%;
  pointer-events: none;
  z-index: 10;
  opacity: 0.3;
}

.cyber-header {
  background: var(--header-bg) !important;
  backdrop-filter: blur(10px);
  z-index: 100;
}

.cyber-text {
  background: linear-gradient(90deg, #4fd1c5, #60a5fa);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  text-shadow: 0 0 15px rgba(79, 209, 197, 0.3);
}

.cyber-card {
  background: var(--card-bg) !important;
  backdrop-filter: blur(12px);
  border: 1px solid var(--border-color) !important;
  border-radius: 12px !important;
  overflow: hidden;
  position: relative;
  transition: all 0.3s ease;
}

.cyber-card:hover {
  border-color: rgba(79, 209, 197, 0.3) !important;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
}

.card-glow {
  position: absolute;
  top: -50px;
  right: -50px;
  width: 150px;
  height: 150px;
  filter: blur(60px);
  opacity: 0.15;
  border-radius: 50%;
  pointer-events: none;
}

.ai-summary {
  border-left: 2px solid rgba(255, 46, 46, 0.3) !important;
}

.gauge-container {
  padding: 20px;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 50%;
  box-shadow: inset 0 0 20px rgba(0, 0, 0, 0.5);
}

.color-cyan {
  color: #4fd1c5;
}
.color-amber {
  color: #fbbf24;
}

.cyber-table {
  background: transparent !important;
}

.cyber-table :deep(th) {
  background: rgba(0, 0, 0, 0.05) !important;
  color: #64748b !important;
  text-transform: uppercase;
  font-size: 10px !important;
  letter-spacing: 1px;
}

.theme--light .cyber-table :deep(td) {
  color: #334155 !important;
}

.matrix-row:hover {
  background: rgba(79, 209, 197, 0.05) !important;
}

.matrix-table-wrapper {
  max-height: 500px;
  overflow-y: auto;
}

.scroll-custom::-webkit-scrollbar {
  width: 4px;
}
.scroll-custom::-webkit-scrollbar-track {
  background: transparent;
}
.scroll-custom::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.1);
  border-radius: 10px;
}

.log-entry {
  transition: background 0.2s;
}

.log-entry:hover {
  background: rgba(255, 255, 255, 0.02);
}

.log-message {
  color: var(--text-dim);
  line-height: 1.4;
  word-break: break-all;
}

.stream-content {
  max-height: 500px;
  overflow-y: auto;
}

.stream-content::-webkit-scrollbar {
  width: 4px;
}
.stream-content::-webkit-scrollbar-track {
  background: transparent;
}
.stream-content::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.3);
  border-radius: 10px;
}
.stream-content::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.5);
}

.loader-container {
  height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.cyber-loader {
  width: 80px;
  height: 80px;
  border: 4px solid #1a1f2c;
  border-top-color: #00f3ff;
  border-radius: 50%;
  animation: cyber-spin 1s linear infinite;
  box-shadow: 0 0 20px rgba(0, 243, 255, 0.2);
}

@keyframes cyber-spin {
  to {
    transform: rotate(360deg);
  }
}

.pulse-red {
  animation: pulse-red-anim 2s infinite;
}

@keyframes pulse-red-anim {
  0% {
    opacity: 1;
    text-shadow: 0 0 5px #ff2e2e;
  }
  50% {
    opacity: 0.5;
    text-shadow: 0 0 20px #ff2e2e;
  }
  100% {
    opacity: 1;
    text-shadow: 0 0 5px #ff2e2e;
  }
}

.tracking-widest {
  letter-spacing: 0.25em;
}
.uppercase {
  text-transform: uppercase;
}

.animate-pulse {
  animation: pulse-key 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

@keyframes pulse-key {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

.discovery-explorer {
  border-top: 2px solid #4fd1c5 !important;
}

.explorer-table :deep(td) {
  border-bottom: 1px solid rgba(255, 255, 255, 0.03) !important;
  vertical-align: top;
  padding-top: 12px !important;
  padding-bottom: 12px !important;
}

.path-cell {
  word-break: break-all;
  font-size: 11px;
}

.value-cell {
  color: #f1f5f9;
  font-size: 12px;
}

.search-input :deep(.v-field__outline) {
  --v-field-border-opacity: 0.1;
}

.explorer-row:hover {
  background: rgba(79, 209, 197, 0.05) !important;
}

.animate-pulse {
  animation: pulse-key 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

.cyber-panels {
  background: transparent !important;
}

.group-panel {
  background: rgba(0, 0, 0, 0.1) !important;
  border-bottom: 1px solid var(--border-color) !important;
}

.theme--light .group-panel {
  background: rgba(0, 0, 0, 0.02) !important;
}

.text-tiny {
  font-size: 9px;
}

.opacity-20 {
  opacity: 0.2;
}
.opacity-30 {
  opacity: 0.3;
}
.opacity-50 {
  opacity: 0.5;
}

.text-success {
  color: #4ade80 !important;
}
.text-error {
  color: #f87171 !important;
}
.text-info {
  color: #60a5fa !important;
}
.text-primary {
  color: #4fd1c5 !important;
}
.text-main {
  color: var(--text-main) !important;
}

/* EXPLAIER ENGINE NEW STYLES */
.analysis-card {
  border-left: 4px solid #4fd1c5 !important;
  box-shadow: 0 0 30px rgba(79, 209, 197, 0.1) !important;
}

.critical-alert-banner {
  background: rgba(248, 113, 113, 0.1);
  border-left: 4px solid #f87171;
  color: #f87171;
}

.analysis-section-title {
  font-size: 10px;
  letter-spacing: 2px;
  color: #64748b;
  font-weight: 800;
  font-family: "JetBrains Mono", monospace;
  text-transform: uppercase;
}

.analysis-text-box {
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.05);
  line-height: 1.6;
  white-space: pre-wrap;
  word-wrap: break-word;
  overflow: visible;
}

.recommendations-box {
  background: rgba(79, 209, 197, 0.05);
  border: 1px dashed rgba(79, 209, 197, 0.2);
}

.validity-box {
  background: rgba(0, 0, 0, 0.1);
}
</style>

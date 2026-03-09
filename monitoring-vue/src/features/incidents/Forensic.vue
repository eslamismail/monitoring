<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useTheme } from "vuetify";
import { incidentService } from "@api";
import moment from "moment";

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
        ProcessId: obj["PID"],
        Name: obj["Image Name"],
        MemoryMB: Math.round(memMB * 100) / 100,
        Status: obj["Status"],
        CommandLine:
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
        ProcessId: parts[1],
        Name: parts[10] || parts[0],
        MemoryMB: parseFloat(parts[3] || "0"),
        CommandLine: parts.slice(10).join(" "),
      };
    });
  }

  return [];
});

const parsedLogs = computed(() => {
  const logs = rawData.value?.system_diagnostics?.system_logs || [];
  if (Array.isArray(logs)) return logs;

  if (typeof logs === "string") {
    return logs.split("\n").map((line) => ({
      Message: line,
      LevelDisplayName: "Info",
      TimeCreated: new Date(),
    }));
  }

  return [];
});

const filteredLogs = computed(() => {
  return parsedLogs.value.filter((log: any) => {
    const level = (log.LevelDisplayName || "").toLowerCase();
    const msg = (log.Message || "").toLowerCase();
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
  if (Array.isArray(conn)) return conn;
  return [];
});

const topRemoteIPs = computed(() => {
  const counts: Record<string, number> = {};
  connections.value.forEach((conn: any) => {
    const ip =
      conn.RemoteAddress ||
      conn.remote_address ||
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
      </div>
    </v-app-bar>

    <div class="dashboard-content pa-6 pt-10">
      <div v-if="loading" class="loader-container">
        <div class="cyber-loader"></div>
        <div
          class="mt-6 font-mono text-primary text-uppercase tracking-widest animate-pulse"
        >
          Initializing Neural Link...
        </div>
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
                      {{
                        moment(rawData.timestamp).format("YYYY-MM-DD HH:mm:ss")
                      }}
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
                      :key="proc.ProcessId"
                      class="matrix-row"
                    >
                      <td class="font-mono text-primary">
                        {{ proc.ProcessId }}
                      </td>
                      <td class="font-weight-bold text-white">
                        {{ proc.Name }}
                      </td>
                      <td>
                        <div class="d-flex align-center">
                          <span
                            class="mr-2 font-mono text-caption"
                            :class="proc.MemoryMB > 500 ? 'text-error' : ''"
                            >{{ proc.MemoryMB }}MB</span
                          >
                          <v-progress-linear
                            :model-value="
                              Math.min(100, (proc.MemoryMB / 2000) * 100)
                            "
                            :color="proc.MemoryMB > 500 ? 'error' : 'primary'"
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
                          {{ proc.CommandLine || proc.Status || "CORE_SYSTEM" }}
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
                  >CRITICAL_EVENT_FLUX</span
                >
              </v-card-title>

              <v-card-text class="pa-0 stream-content scroll-custom">
                <div
                  v-for="(log, idx) in filteredLogs"
                  :key="idx"
                  class="log-entry px-4 py-3 border-b"
                >
                  <div class="d-flex justify-space-between align-center mb-1">
                    <span
                      class="font-mono text-uppercase text-caption font-weight-black"
                      :style="{ color: getLogColor(log.LevelDisplayName) }"
                    >
                      [{{ log.LevelDisplayName || "WARNING" }}]
                    </span>
                    <span class="text-caption text-disabled font-mono">{{
                      moment(log.TimeCreated).format("HH:mm:ss")
                    }}</span>
                  </div>
                  <div class="text-body-2 font-mono log-message">
                    {{ log.Message }}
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
</style>

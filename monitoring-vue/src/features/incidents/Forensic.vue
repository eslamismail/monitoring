<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import moment from "moment";
import { useRoute, useRouter } from "vue-router";
import { incidentService } from "@api";
import { formatDateTime, formatTimeOnly } from "@utils/format";

const route = useRoute();
const router = useRouter();

const incidentId = computed(() => {
  const id = route.params.id;
  return id ? parseInt(id as string) : null;
});

const loading = ref(false);
const error = ref<string | null>(null);
const rawData = ref<any>(null);
const searchQuery = ref("");
const showDeepDiscovery = ref(false);
const systemEventsFilter = ref<string>("all");
const securitySearchQuery = ref("");
const systemEventsSearchQuery = ref("");

const fetchData = async () => {
  if (!incidentId.value) return;
  loading.value = true;
  error.value = null;
  try {
    rawData.value = await incidentService.getForensic(incidentId.value);
  } catch (err: any) {
    error.value =
      err.response?.data?.message || "Failed to load forensic report";
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchData());

// --- Data Normalization Engine ---

const parsedProcesses = computed((): any[] => {
  const source = rawData.value?.system_diagnostics?.processes;
  if (!source) return [];

  if (Array.isArray(source)) return source;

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
  let logs =
    rawData.value?.system_diagnostics?.system_logs ||
    rawData.value?.system_diagnostics?.logs ||
    [];

  if (logs && typeof logs === "object" && !Array.isArray(logs) && logs.data) {
    logs = logs.data;
  }

  if (logs && typeof logs === "object" && !Array.isArray(logs)) {
    logs = [logs];
  }

  if (Array.isArray(logs)) {
    return logs.map((log) => {
      let levelName = log.level_display_name || log.LevelDisplayName || "";
      const numericLevel = log.level || log.Level;
      if (numericLevel !== undefined && numericLevel !== null) {
        const lvlNum = Number(numericLevel);
        if (lvlNum === 1) levelName = "Critical";
        else if (lvlNum === 2) levelName = "Error";
        else if (lvlNum === 3) levelName = "Warning";
        else if (lvlNum === 4 || lvlNum === 0) levelName = "Information";
      }
      if (!levelName) {
        levelName = "Info";
      }
      return {
        message: log.message || log.Message || "",
        level_display_name: levelName,
        time_created: log.time_created || log.TimeCreated || moment().toDate(),
        id: log.id || log.Id || 0,
      };
    });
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
  const criticalEventIds =
    rawData.value?.treatment?.os_diagnostics?.critical_event_ids || [];
  return parsedLogs.value.filter((log: any) => {
    if (criticalEventIds.includes(Number(log.id))) return true;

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

const gaugePercent = computed(() =>
  Math.min(100, (reconstructionError.value / 10000) * 100),
);
const gaugeColor = computed(() => {
  if (reconstructionError.value > 5000) return "#f87171";
  if (reconstructionError.value > 1000) return "#fbbf24";
  return "#34d399";
});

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

// --- Security Logs ---
const parsedSecurityLogs = computed(() => {
  let logs = rawData.value?.system_diagnostics?.security_logs || [];
  if (logs && typeof logs === "object" && !Array.isArray(logs)) {
    logs = [logs];
  }
  if (!Array.isArray(logs)) return [];
  return logs.map((log: any) => {
    const eventId = log.id || log.Id || 0;
    let eventType = "Unknown";
    let eventColor = "#94a3b8";
    if (eventId === 4624) {
      eventType = "Logon";
      eventColor = "#34d399";
    } else if (eventId === 4625) {
      eventType = "Failed Logon";
      eventColor = "#f87171";
    } else if (eventId === 4634) {
      eventType = "Logoff";
      eventColor = "#60a5fa";
    } else if (eventId === 4648) {
      eventType = "Explicit Creds";
      eventColor = "#fbbf24";
    } else if (eventId === 4672) {
      eventType = "Special Privileges";
      eventColor = "#a78bfa";
    }
    return {
      time_created: log.time_created || log.TimeCreated || "",
      id: eventId,
      event_type: eventType,
      event_color: eventColor,
      message: log.message || log.Message || "",
    };
  });
});

const filteredSecurityLogs = computed(() => {
  let logs = parsedSecurityLogs.value;
  if (securitySearchQuery.value) {
    const q = securitySearchQuery.value.toLowerCase();
    logs = logs.filter(
      (l: any) =>
        l.message.toLowerCase().includes(q) ||
        l.event_type.toLowerCase().includes(q),
    );
  }
  return logs;
});

const failedLogonCount = computed(
  () => parsedSecurityLogs.value.filter((l: any) => l.id === 4625).length,
);
const successfulLogonCount = computed(
  () => parsedSecurityLogs.value.filter((l: any) => l.id === 4624).length,
);
const isBruteForceDetected = computed(() => failedLogonCount.value > 5);

// --- Command History ---
const parsedCommandHistory = computed(() => {
  let history = rawData.value?.system_diagnostics?.command_history || [];
  if (history && typeof history === "object" && !Array.isArray(history)) {
    history = [history];
  }
  if (!Array.isArray(history)) return [];
  return history.map((entry: any) => ({
    user: entry.user || entry.User || "unknown",
    command: entry.command || entry.Command || entry.cmd || "",
  }));
});

const groupedCommandHistory = computed(() => {
  const groups: Record<string, string[]> = {};
  parsedCommandHistory.value.forEach((entry: any) => {
    if (!groups[entry.user]) groups[entry.user] = [];
    groups[entry.user].push(entry.command);
  });
  return Object.entries(groups).map(([user, commands]) => ({
    user,
    commands,
  }));
});

// --- Full System Events ---
const parsedFullSystemEvents = computed(() => {
  let logs =
    rawData.value?.system_diagnostics?.system_logs ||
    rawData.value?.system_diagnostics?.logs ||
    [];

  if (logs && typeof logs === "object" && !Array.isArray(logs) && logs.data) {
    logs = logs.data;
  }

  if (logs && typeof logs === "object" && !Array.isArray(logs)) {
    logs = [logs];
  }

  if (!Array.isArray(logs)) return [];
  return logs.map((log: any) => {
    let levelName = log.level_display_name || log.LevelDisplayName || "";
    const numericLevel = log.level || log.Level;
    if (numericLevel !== undefined && numericLevel !== null) {
      const lvlNum = Number(numericLevel);
      if (lvlNum === 1) levelName = "Critical";
      else if (lvlNum === 2) levelName = "Error";
      else if (lvlNum === 3) levelName = "Warning";
      else if (lvlNum === 4 || lvlNum === 0) levelName = "Information";
    }
    if (!levelName) {
      levelName = "Info";
    }
    return {
      time_created: log.time_created || log.TimeCreated || "",
      id: log.id || log.Id || 0,
      level_display_name: levelName,
      provider_name: log.provider_name || log.ProviderName || "",
      message: log.message || log.Message || "",
    };
  });
});

const filteredSystemEvents = computed(() => {
  let events = parsedFullSystemEvents.value;
  if (systemEventsFilter.value !== "all") {
    events = events.filter(
      (e: any) =>
        e.level_display_name.toLowerCase() ===
        systemEventsFilter.value.toLowerCase(),
    );
  }
  if (systemEventsSearchQuery.value) {
    const q = systemEventsSearchQuery.value.toLowerCase();
    events = events.filter(
      (e: any) =>
        e.message.toLowerCase().includes(q) ||
        e.provider_name.toLowerCase().includes(q) ||
        String(e.id).includes(q),
    );
  }
  return events;
});

const systemEventCounts = computed(() => {
  const counts = { error: 0, warning: 0, info: 0, total: 0 };
  parsedFullSystemEvents.value.forEach((e: any) => {
    counts.total++;
    const level = e.level_display_name?.toLowerCase() || "";
    if (level.includes("error") || level.includes("critical")) counts.error++;
    else if (level.includes("warning")) counts.warning++;
    else counts.info++;
  });
  return counts;
});

const getLogColor = (level: string) => {
  const l = level?.toLowerCase();
  if (l?.includes("error") || l?.includes("critical")) return "#f87171";
  if (l?.includes("warning")) return "#fbbf24";
  return "#34d399";
};

const copyToClipboard = () => {
  if (!rawData.value) return;
  navigator.clipboard.writeText(JSON.stringify(rawData.value, null, 2));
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
  if (val === null) return "fv--null";
  if (typeof val === "boolean") return val ? "fv--bool-true" : "fv--bool-false";
  if (typeof val === "number") return "fv--number";
  if (typeof val === "string") {
    if (val.startsWith("http")) return "fv--url";
    return "fv--string";
  }
  return "";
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

const deviceId = computed(
  () => rawData.value?.device_id || rawData.value?.device?.id,
);

// --- Table headers ---
const processHeaders = [
  { title: "PID", key: "process_id", sortable: true, width: "80px" },
  { title: "Process", key: "name", sortable: true },
  { title: "Memory", key: "memory_mb", sortable: true, width: "180px" },
  { title: "Info", key: "command_line", sortable: false },
];

const systemEventHeaders = [
  { title: "Time", key: "time_created", sortable: true, width: "140px" },
  { title: "ID", key: "id", sortable: true, width: "70px" },
  { title: "Level", key: "level_display_name", sortable: true, width: "110px" },
  { title: "Provider", key: "provider_name", sortable: true, width: "160px" },
  { title: "Message", key: "message", sortable: false },
];

const securityHeaders = [
  { title: "Time", key: "time_created", sortable: true, width: "140px" },
  { title: "ID", key: "id", sortable: true, width: "70px" },
  { title: "Type", key: "event_type", sortable: true, width: "140px" },
  { title: "Message", key: "message", sortable: false },
];

const discoveryHeaders = [
  { title: "Property", key: "key", sortable: true, width: "35%" },
  { title: "Value", key: "value", sortable: false },
  {
    title: "Tags",
    key: "tags",
    sortable: false,
    align: "end" as const,
    width: "110px",
  },
];

// --- Computed display values ---
const anomalyScorePercent = computed(
  () => `${(anomalyScore.value * 100).toFixed(2)}%`,
);
const anomalyBarWidth = computed(() => `${anomalyScore.value * 100}%`);
const reconstructionErrorRounded = computed(() =>
  Math.round(reconstructionError.value),
);

const gaugeDashArray = computed(
  () => `${gaugePercent.value * 3.14159} 314.159`,
);

const gaugeStatusClass = computed(() =>
  isCritical.value ? "foren-gauge-status--crit" : "foren-gauge-status--ok",
);
const gaugeStatusIcon = computed(() =>
  isCritical.value ? "mdi-alert-decagram" : "mdi-shield-check",
);
const gaugeStatusText = computed(() =>
  isCritical.value ? "Critical Risk" : "Stable",
);

const loadingIconClass = computed(() =>
  loading.value ? "mdi-loading foren-spin" : "mdi-refresh",
);

const memoryCompressionWarnClass = computed(() => {
  const mb = rawData.value?.treatment?.resource_summary?.memory_compression_mb;
  return mb > 1024 ? "foren-res-row__val--warn" : "";
});

const retrainChipClass = computed(() => {
  const rec = rawData.value?.treatment?.ai_validity?.retrain_recommendation;
  return rec?.startsWith("Yes")
    ? "foren-validity__chip--warn"
    : "foren-validity__chip--ok";
});
const retrainIconClass = computed(() => {
  const rec = rawData.value?.treatment?.ai_validity?.retrain_recommendation;
  return rec?.startsWith("Yes") ? "mdi-refresh" : "mdi-check";
});

const deepDiscoveryToggleLabel = computed(() =>
  showDeepDiscovery.value ? "Collapse" : "Expand All",
);

// --- Navigation ---
const goToDevice = () => {
  if (deviceId.value) {
    router.push({ name: "devices.show", params: { id: deviceId.value } });
  }
};
const toggleDeepDiscovery = () => {
  showDeepDiscovery.value = !showDeepDiscovery.value;
};
const setEventsFilter = (filter: string) => {
  systemEventsFilter.value = filter;
};
</script>

<template>
  <div class="foren">
    <!-- Nav bar -->
    <div class="foren-nav">
      <button class="foren-nav__back" @click="router.back()">
        <span class="mdi mdi-chevron-left"></span>
      </button>
      <div class="foren-nav__title">
        <span class="mdi mdi-magnify-scan foren-nav__ico"></span>
        Forensic Report
        <span class="foren-nav__id">#{{ incidentId }}</span>
      </div>
      <div class="foren-nav__device" v-if="rawData?.device_name">
        <span class="mdi mdi-server"></span>
        {{ rawData.device_name }}
        <button
          v-if="deviceId"
          class="foren-nav__device-btn"
          @click="goToDevice"
          title="View Device Details"
        >
          <span class="mdi mdi-arrow-top-right"></span>
        </button>
      </div>
      <div class="foren-nav__actions">
        <button
          class="foren-nav__btn"
          @click="fetchData"
          :disabled="loading"
          title="Refresh"
        >
          <span class="mdi" :class="loadingIconClass"></span>
        </button>
        <button
          class="foren-nav__btn"
          @click="copyToClipboard"
          title="Copy raw JSON"
        >
          <span class="mdi mdi-content-copy"></span>
        </button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="foren-body">
      <div class="foren-skel-grid">
        <div class="foren-skel foren-skel--tall"></div>
        <div class="foren-skel-col">
          <div class="foren-skel"></div>
          <div class="foren-skel"></div>
          <div class="foren-skel"></div>
        </div>
      </div>
      <div class="foren-skel foren-skel--wide foren-skel--mt"></div>
      <div class="foren-skel-row foren-skel--mt">
        <div class="foren-skel foren-skel--tall"></div>
        <div class="foren-skel foren-skel--tall"></div>
      </div>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="foren-error">
      <span class="mdi mdi-alert-circle-outline foren-error__ico"></span>
      <p>{{ error }}</p>
      <button class="foren-btn foren-btn--ghost" @click="fetchData">
        Try Again
      </button>
    </div>

    <!-- Content -->
    <div v-else-if="rawData" class="foren-body">
      <!-- Section 1: AI Metrics -->
      <div class="foren-metrics-row">
        <!-- Gauge card -->
        <div class="foren-card foren-gauge-card">
          <div class="foren-card__hdr">
            <span class="mdi mdi-brain foren-card__ico"></span>
            Anomaly Depth
          </div>
          <div class="foren-gauge-wrap">
            <svg class="foren-gauge-svg" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="50"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                stroke-width="10"
              />
              <circle
                cx="60"
                cy="60"
                r="50"
                fill="none"
                :stroke="gaugeColor"
                stroke-width="10"
                stroke-linecap="round"
                :stroke-dasharray="gaugeDashArray"
                stroke-dashoffset="78.54"
                style="transition: stroke-dasharray 0.5s ease"
              />
            </svg>
            <div class="foren-gauge-val">
              <div class="foren-gauge-val__num" :style="{ color: gaugeColor }">
                {{ reconstructionErrorRounded }}
              </div>
              <div class="foren-gauge-val__lbl">REC ERR</div>
            </div>
          </div>
          <div class="foren-gauge-status" :class="gaugeStatusClass">
            <span class="mdi" :class="gaugeStatusIcon"></span>
            {{ gaugeStatusText }}
          </div>
        </div>

        <!-- Stat cards -->
        <div class="foren-stat-col">
          <div class="foren-card foren-stat-card">
            <div class="foren-stat-card__label">Anomaly Factor</div>
            <div class="foren-stat-card__val foren-stat-card__val--purple">
              {{ anomalyScorePercent }}
            </div>
            <div class="foren-bar">
              <div
                class="foren-bar__fill"
                :style="{ width: anomalyBarWidth, background: '#7c6af7' }"
              ></div>
            </div>
          </div>

          <div class="foren-card foren-stat-card">
            <div class="foren-stat-card__label">Forensic Source</div>
            <div class="foren-stat-card__val">
              {{ rawData.system_diagnostics?.source || "Generic" }}
            </div>
            <div class="foren-stat-card__sub">
              Captured: {{ formatDateTime(rawData.timestamp) }}
            </div>
          </div>

          <div class="foren-card foren-stat-card">
            <div class="foren-stat-card__label">Network Sockets</div>
            <div class="foren-stat-card__val foren-stat-card__val--amber">
              {{ connections.length }}
            </div>
            <div class="foren-ip-chips">
              <span
                v-for="[ip, hits] in topRemoteIPs"
                :key="ip"
                class="foren-ip-chip"
              >
                {{ ip }} ({{ hits }})
              </span>
              <span
                v-if="topRemoteIPs.length === 0"
                class="foren-stat-card__sub"
                >No external traffic</span
              >
            </div>
          </div>
        </div>
      </div>

      <!-- Section 2: AI Explainer -->
      <div v-if="rawData.treatment" class="foren-card foren-card--mt">
        <div class="foren-card__hdr">
          <span class="mdi mdi-creation foren-card__ico"></span>
          Root Cause Analysis
          <span class="foren-hdr-chip">Intelligence Layer</span>
        </div>

        <!-- Critical alerts -->
        <div
          v-if="rawData.treatment.critical_alerts?.length"
          class="foren-alerts"
        >
          <div
            v-for="(alert, idx) in rawData.treatment.critical_alerts"
            :key="idx"
            class="foren-alert-banner"
          >
            <span class="mdi mdi-alert-decagram foren-alert-banner__ico"></span>
            {{ alert }}
          </div>
        </div>

        <div class="foren-analysis-grid">
          <!-- Left: root cause + recommendations -->
          <div>
            <div class="foren-section-label">
              <span class="mdi mdi-text-search"></span>
              Root Cause
            </div>
            <div class="foren-text-block">
              {{ rawData.treatment.root_cause_analysis }}
            </div>

            <div class="foren-section-label foren-section-label--mt">
              <span class="mdi mdi-playlist-check"></span>
              Recommendations
            </div>
            <div class="foren-recs">
              <div
                v-for="(
                  rec, idx
                ) in rawData.treatment.final_recommendation?.split('\n')"
                :key="idx"
                class="foren-rec"
              >
                <span class="mdi mdi-arrow-right-circle foren-rec__ico"></span>
                <span>{{ rec }}</span>
              </div>
            </div>
          </div>

          <!-- Right: resource summary + AI validity -->
          <div>
            <div class="foren-section-label">
              <span class="mdi mdi-chart-donut"></span>
              Resource Intelligence
            </div>
            <div class="foren-res-list">
              <div class="foren-res-row">
                <span class="foren-res-row__lbl"
                  ><span class="mdi mdi-memory"></span> Total RAM</span
                >
                <span class="foren-res-row__val"
                  >{{
                    rawData.treatment.resource_summary?.total_ram_usage_mb
                  }}
                  MB</span
                >
              </div>
              <div class="foren-res-row">
                <span class="foren-res-row__lbl"
                  ><span class="mdi mdi-compress"></span> Compression</span
                >
                <span
                  class="foren-res-row__val"
                  :class="memoryCompressionWarnClass"
                  >{{
                    rawData.treatment.resource_summary?.memory_compression_mb
                  }}
                  MB</span
                >
              </div>
              <div class="foren-res-row">
                <span class="foren-res-row__lbl"
                  ><span class="mdi mdi-application-browser"></span> Browser
                  Load</span
                >
                <span class="foren-res-row__val">
                  {{ rawData.treatment.resource_summary?.browser_usage_mb }} MB
                  ({{ rawData.treatment.resource_summary?.browser_percentage }})
                </span>
              </div>
            </div>

            <div class="foren-section-label foren-section-label--mt">
              <span class="mdi mdi-brain-sync"></span>
              AI Validity
            </div>
            <div class="foren-validity">
              <div class="foren-validity__box">
                {{ rawData.treatment.ai_validity?.analysis_linkage }}
              </div>
              <div class="foren-validity__chip" :class="retrainChipClass">
                <span class="mdi" :class="retrainIconClass"></span>
                Retrain:
                {{ rawData.treatment.ai_validity?.retrain_recommendation }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Section 3: Processes + Logs -->
      <div class="foren-diag-row foren-card--mt">
        <!-- Process table -->
        <div class="foren-card">
          <div class="foren-card__hdr">
            <span class="mdi mdi-application-cog foren-card__ico"></span>
            Process Consumption
            <span class="foren-card__count">{{ parsedProcesses.length }}</span>
          </div>
          <v-data-table
            :headers="processHeaders"
            :items="parsedProcesses"
            :items-per-page="15"
            class="foren-v-table"
            hover
          >
            <template #item.process_id="{ item }">
              <span class="foren-table__pid">{{ item.process_id }}</span>
            </template>
            <template #item.name="{ item }">
              <span class="foren-table__name">{{ item.name }}</span>
            </template>
            <template #item.memory_mb="{ item }">
              <div class="foren-proc-mem">
                <span
                  :class="
                    item.memory_mb > 500
                      ? 'foren-proc-mem__val--high'
                      : 'foren-proc-mem__val'
                  "
                >
                  {{ item.memory_mb }}MB
                </span>
                <div class="foren-bar foren-bar--sm">
                  <div
                    class="foren-bar__fill"
                    :style="{
                      width: `${Math.min(100, (item.memory_mb / 2000) * 100)}%`,
                      background: item.memory_mb > 500 ? '#f87171' : '#7c6af7',
                    }"
                  ></div>
                </div>
              </div>
            </template>
            <template #item.command_line="{ item }">
              <span class="foren-table__meta">{{
                item.command_line || item.status || "—"
              }}</span>
            </template>
            <template #no-data>
              <span class="foren-table__empty">No process data available</span>
            </template>
          </v-data-table>
        </div>

        <!-- System logs -->
        <div class="foren-card">
          <div class="foren-card__hdr">
            <span
              class="mdi mdi-alert-circle foren-card__ico foren-card__ico--red"
            ></span>
            Critical Events
            <span class="foren-card__count">{{ filteredLogs.length }}</span>
          </div>
          <div class="foren-logs">
            <div
              v-for="(log, idx) in filteredLogs"
              :key="idx"
              class="foren-log"
            >
              <div class="foren-log__header">
                <span
                  class="foren-log__level"
                  :style="{ color: getLogColor(log.level_display_name) }"
                  >{{ log.level_display_name || "Warning" }}</span
                >
                <span class="foren-log__time">{{
                  formatTimeOnly(log.time_created)
                }}</span>
              </div>
              <div class="foren-log__msg">{{ log.message }}</div>
            </div>
            <div v-if="filteredLogs.length === 0" class="foren-logs__empty">
              <span class="mdi mdi-shield-check-outline"></span>
              No critical events in log slice
            </div>
          </div>
        </div>
      </div>

      <!-- Section 4: Full System Events -->
      <div class="foren-card foren-card--mt">
        <div class="foren-card__hdr">
          <span class="mdi mdi-format-list-bulleted foren-card__ico"></span>
          System Events
          <span class="foren-card__count">{{
            parsedFullSystemEvents.length
          }}</span>
          <div class="foren-sysev-controls">
            <div class="foren-sysev-tabs">
              <button
                class="foren-sysev-tab"
                :class="{
                  'foren-sysev-tab--active': systemEventsFilter === 'all',
                }"
                @click="setEventsFilter('all')"
              >
                All
                <span class="foren-sysev-tab__count">{{
                  systemEventCounts.total
                }}</span>
              </button>
              <button
                class="foren-sysev-tab foren-sysev-tab--err"
                :class="{
                  'foren-sysev-tab--active': systemEventsFilter === 'error',
                }"
                @click="setEventsFilter('error')"
              >
                Error
                <span class="foren-sysev-tab__count">{{
                  systemEventCounts.error
                }}</span>
              </button>
              <button
                class="foren-sysev-tab foren-sysev-tab--warn"
                :class="{
                  'foren-sysev-tab--active': systemEventsFilter === 'warning',
                }"
                @click="setEventsFilter('warning')"
              >
                Warning
                <span class="foren-sysev-tab__count">{{
                  systemEventCounts.warning
                }}</span>
              </button>
              <button
                class="foren-sysev-tab foren-sysev-tab--info"
                :class="{
                  'foren-sysev-tab--active':
                    systemEventsFilter === 'information',
                }"
                @click="setEventsFilter('information')"
              >
                Info
                <span class="foren-sysev-tab__count">{{
                  systemEventCounts.info
                }}</span>
              </button>
            </div>
            <div class="foren-search">
              <span class="mdi mdi-magnify foren-search__ico"></span>
              <input
                v-model="systemEventsSearchQuery"
                type="text"
                placeholder="Search events..."
                class="foren-search__input"
              />
            </div>
          </div>
        </div>
        <v-data-table
          :headers="systemEventHeaders"
          :items="filteredSystemEvents"
          :items-per-page="20"
          class="foren-v-table"
          hover
        >
          <template #item.time_created="{ item }">
            <span class="foren-table__meta">{{
              formatTimeOnly(item.time_created)
            }}</span>
          </template>
          <template #item.id="{ item }">
            <span class="foren-table__pid">{{ item.id }}</span>
          </template>
          <template #item.level_display_name="{ item }">
            <span
              class="foren-severity-pill"
              :style="{
                color: getLogColor(item.level_display_name),
                background: getLogColor(item.level_display_name) + '18',
              }"
              >{{ item.level_display_name }}</span
            >
          </template>
          <template #item.provider_name="{ item }">
            <span class="foren-table__meta">{{ item.provider_name }}</span>
          </template>
          <template #item.message="{ item }">
            <span class="foren-sysev-msg">{{ item.message }}</span>
          </template>
          <template #no-data>
            <div class="foren-table__empty">
              <span class="mdi mdi-format-list-bulleted-square"></span>
              No system events available
            </div>
          </template>
        </v-data-table>
      </div>

      <!-- Section 5: Authentication & Security Log -->
      <div class="foren-card foren-card--mt">
        <div class="foren-card__hdr">
          <span
            class="mdi mdi-shield-lock foren-card__ico foren-card__ico--amber"
          ></span>
          Authentication & Security
          <span class="foren-card__count">{{ parsedSecurityLogs.length }}</span>
          <div class="foren-auth-stats">
            <span class="foren-auth-stat foren-auth-stat--success">
              <span class="mdi mdi-check-circle"></span>
              {{ successfulLogonCount }}
            </span>
            <span class="foren-auth-stat foren-auth-stat--fail">
              <span class="mdi mdi-close-circle"></span>
              {{ failedLogonCount }}
            </span>
          </div>
          <div class="foren-search">
            <span class="mdi mdi-magnify foren-search__ico"></span>
            <input
              v-model="securitySearchQuery"
              type="text"
              placeholder="Search auth logs..."
              class="foren-search__input"
            />
          </div>
        </div>

        <!-- Brute force alert -->
        <div v-if="isBruteForceDetected" class="foren-brute-alert">
          <span class="mdi mdi-alert-decagram foren-brute-alert__ico"></span>
          <div class="foren-brute-alert__text">
            <strong>Brute Force Warning:</strong>
            {{ failedLogonCount }} failed logon attempts detected in this
            snapshot. Immediate investigation recommended.
          </div>
        </div>

        <v-data-table
          :headers="securityHeaders"
          :items="filteredSecurityLogs"
          :items-per-page="20"
          class="foren-v-table"
          hover
        >
          <template #item.time_created="{ item }">
            <span class="foren-table__meta">{{
              formatTimeOnly(item.time_created)
            }}</span>
          </template>
          <template #item.id="{ item }">
            <span class="foren-table__pid">{{ item.id }}</span>
          </template>
          <template #item.event_type="{ item }">
            <span
              class="foren-severity-pill"
              :style="{
                color: item.event_color,
                background: item.event_color + '18',
              }"
              >{{ item.event_type }}</span
            >
          </template>
          <template #item.message="{ item }">
            <span class="foren-sysev-msg">{{ item.message }}</span>
          </template>
          <template #no-data>
            <div class="foren-table__empty">
              <span class="mdi mdi-shield-check-outline"></span>
              No authentication events captured
            </div>
          </template>
        </v-data-table>
      </div>

      <!-- Section 6: Command History -->
      <div class="foren-card foren-card--mt">
        <div class="foren-card__hdr">
          <span class="mdi mdi-console foren-card__ico"></span>
          Command History
          <span class="foren-card__count">{{
            parsedCommandHistory.length
          }}</span>
        </div>
        <div v-if="groupedCommandHistory.length > 0" class="foren-cmdhist">
          <details
            v-for="group in groupedCommandHistory"
            :key="group.user"
            class="foren-cmdhist-group"
            open
          >
            <summary class="foren-cmdhist-group__hdr">
              <span
                class="mdi mdi-account-circle foren-cmdhist-group__ico"
              ></span>
              <span class="foren-cmdhist-group__user">{{ group.user }}</span>
              <span class="foren-cmdhist-group__count"
                >{{ group.commands.length }} commands</span
              >
              <span class="mdi mdi-chevron-down foren-panel__chevron"></span>
            </summary>
            <div class="foren-cmdhist-group__body">
              <div
                v-for="(cmd, idx) in group.commands"
                :key="idx"
                class="foren-cmd-line"
              >
                <span class="foren-cmd-line__prompt">$</span>
                <code class="foren-cmd-line__text">{{ cmd }}</code>
              </div>
            </div>
          </details>
        </div>
        <div v-else class="foren-logs__empty">
          <span class="mdi mdi-console-line"></span>
          No command history available
        </div>
      </div>

      <!-- Section 7: Deep Discovery -->
      <div class="foren-card foren-card--mt">
        <div class="foren-card__hdr">
          <span class="mdi mdi-magnify-expand foren-card__ico"></span>
          Deep Discovery
          <div class="foren-discovery-controls">
            <div class="foren-search">
              <span class="mdi mdi-magnify foren-search__ico"></span>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Search data..."
                class="foren-search__input"
              />
            </div>
            <button
              class="foren-btn foren-btn--ghost foren-btn--sm"
              @click="toggleDeepDiscovery"
            >
              {{ deepDiscoveryToggleLabel }}
            </button>
          </div>
        </div>

        <div v-if="groupedDiscoveredData.length === 0" class="foren-empty">
          No data matches the query
        </div>

        <details
          v-for="group in groupedDiscoveredData"
          :key="group.name"
          class="foren-panel"
          v-show="showDeepDiscovery || !group.isStandard"
          :open="showDeepDiscovery || !group.isStandard"
        >
          <summary class="foren-panel__header">
            <span
              class="mdi foren-panel__ico"
              :class="group.isStandard ? 'mdi-database' : 'mdi-brain'"
            ></span>
            {{ group.name }}
            <span class="foren-panel__count">{{ group.items.length }}</span>
            <span class="mdi mdi-chevron-down foren-panel__chevron"></span>
          </summary>
          <div class="foren-panel__body">
            <v-data-table
              :headers="discoveryHeaders"
              :items="group.items"
              :items-per-page="-1"
              hide-default-footer
              density="compact"
              class="foren-v-table foren-v-table--compact"
            >
              <template #item.key="{ item }">
                <div class="foren-table__key">
                  <div class="foren-key-row">
                    <span
                      class="mdi foren-key-ico"
                      :class="getIconForKey(item.key)"
                    ></span>
                    {{ getFriendlyLabel(item.key) }}
                  </div>
                  <div class="foren-key-path">{{ item.key }}</div>
                </div>
              </template>
              <template #item.value="{ item }">
                <span class="foren-val" :class="getValueColor(item.value)">{{
                  formatValue(item.value)
                }}</span>
              </template>
              <template #item.tags="{ item }">
                <div style="text-align: right">
                  <span
                    v-if="!isStandardKey(item.key)"
                    class="foren-tag foren-tag--discovery"
                    >discovery</span
                  >
                  <span
                    v-if="typeof item.value === 'number' && item.value > 1000"
                    class="foren-tag foren-tag--stress"
                    >stress</span
                  >
                </div>
              </template>
            </v-data-table>
          </div>
        </details>
      </div>
    </div>

    <!-- No data -->
    <div v-else class="foren-error">
      <span class="mdi mdi-file-search-outline foren-error__ico"></span>
      <p>No forensic data found for this incident.</p>
    </div>
  </div>
</template>

<style scoped>
.foren {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* Nav */
.foren-nav {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 24px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  background: rgba(var(--v-theme-surface), 0.6);
  backdrop-filter: blur(8px);
  position: sticky;
  top: 0;
  z-index: 10;
}

.foren-nav__back {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
  transition: all 0.15s;
}
.foren-nav__back:hover {
  background: rgba(var(--v-theme-on-surface), 0.09);
}

.foren-nav__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.9);
}
.foren-nav__ico {
  color: #7c6af7;
  font-size: 16px;
}
.foren-nav__id {
  color: #7c6af7;
  font-size: 0.8rem;
  background: rgba(124, 106, 247, 0.1);
  padding: 2px 8px;
  border-radius: 6px;
}

.foren-nav__device {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.7);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  margin-left: 12px;
}

.foren-nav__device-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  border: none;
  cursor: pointer;
  margin-left: 4px;
  transition: all 0.15s;
  font-size: 14px;
}
.foren-nav__device-btn:hover {
  background: rgba(var(--v-theme-primary), 0.25);
  transform: scale(1.1);
}

.foren-nav__actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
}

.foren-nav__btn {
  width: 32px;
  height: 32px;
  border-radius: 7px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.5);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  transition: all 0.15s;
}
.foren-nav__btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.9);
}
.foren-spin {
  animation: foren-spin 0.8s linear infinite;
}
@keyframes foren-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Body */
.foren-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 0;
}

/* Skeleton */
.foren-skel-grid {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 16px;
}
.foren-skel-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.foren-skel-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.foren-skel {
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  height: 100px;
  animation: foren-pulse 1.4s ease-in-out infinite;
}
.foren-skel--tall {
  height: 220px;
}
.foren-skel--wide {
  height: 140px;
}
.foren-skel--mt {
  margin-top: 20px;
}
@keyframes foren-pulse {
  0%,
  100% {
    opacity: 0.4;
  }
  50% {
    opacity: 0.8;
  }
}

/* Error / Empty */
.foren-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 20px;
  gap: 14px;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
.foren-error__ico {
  font-size: 48px;
}
.foren-error p {
  font-size: 0.9rem;
  margin: 0;
}

/* Metrics row */
.foren-metrics-row {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 16px;
  align-items: start;
  margin-bottom: 16px;
}

/* Gauge */
.foren-gauge-card {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.foren-gauge-wrap {
  position: relative;
  width: 160px;
  height: 160px;
  margin: 16px auto 12px;
}
.foren-gauge-svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.foren-gauge-val {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  transform: rotate(90deg);
}
.foren-gauge-val__num {
  font-size: 1.5rem;
  font-weight: 800;
}
.foren-gauge-val__lbl {
  font-size: 0.65rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin-top: 2px;
}

.foren-gauge-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 20px;
  margin-bottom: 16px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.foren-gauge-status--crit {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.foren-gauge-status--ok {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}

/* Stat cards */
.foren-stat-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.foren-stat-card {
  padding: 16px 18px;
}
.foren-stat-card__label {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 6px;
}
.foren-stat-card__val {
  font-size: 1.3rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
  margin-bottom: 6px;
}
.foren-stat-card__val--purple {
  color: #7c6af7;
}
.foren-stat-card__val--amber {
  color: #fbbf24;
}
.foren-stat-card__sub {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
}

.foren-ip-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}
.foren-ip-chip {
  font-size: 0.65rem;
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
  font-weight: 600;
}

/* Progress bar */
.foren-bar {
  height: 4px;
  border-radius: 2px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
  margin-top: 6px;
}
.foren-bar--sm {
  height: 3px;
  width: 60px;
  margin-top: 3px;
}
.foren-bar__fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.4s ease;
}

/* Cards */
.foren-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 12px;
  overflow: hidden;
}
.foren-card--mt {
  margin-top: 16px;
}

.foren-card__hdr {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 13px 18px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.55);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.foren-card__ico {
  font-size: 15px;
  color: #7c6af7;
}
.foren-card__ico--red {
  color: #f87171;
}

.foren-card__count {
  margin-left: auto;
  font-size: 0.65rem;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.4);
  padding: 1px 7px;
  border-radius: 10px;
}

.foren-hdr-chip {
  margin-left: auto;
  font-size: 0.62rem;
  background: rgba(124, 106, 247, 0.1);
  color: #7c6af7;
  padding: 2px 8px;
  border-radius: 6px;
  text-transform: none;
  letter-spacing: 0;
  font-weight: 600;
}

/* Alerts */
.foren-alerts {
  padding: 14px 18px 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.foren-alert-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(248, 113, 113, 0.08);
  border: 1px solid rgba(248, 113, 113, 0.15);
  font-size: 0.85rem;
  font-weight: 600;
  color: #f87171;
}
.foren-alert-banner__ico {
  font-size: 16px;
  flex-shrink: 0;
}

/* Analysis grid */
.foren-analysis-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding: 18px;
}

.foren-section-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.45);
  margin-bottom: 10px;
}
.foren-section-label--mt {
  margin-top: 20px;
}

.foren-text-block {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 0.82rem;
  line-height: 1.6;
  color: rgba(var(--v-theme-on-surface), 0.75);
}

.foren-recs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.foren-rec {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 0.82rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.foren-rec__ico {
  color: #7c6af7;
  font-size: 14px;
  margin-top: 2px;
  flex-shrink: 0;
}

/* Resource list */
.foren-res-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.foren-res-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: 7px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-size: 0.8rem;
}
.foren-res-row__lbl {
  display: flex;
  align-items: center;
  gap: 7px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}
.foren-res-row__val {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.85);
}
.foren-res-row__val--warn {
  color: #f87171;
}

/* Validity */
.foren-validity {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.foren-validity__box {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 7px;
  padding: 10px 12px;
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  line-height: 1.5;
}
.foren-validity__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 5px 12px;
  border-radius: 7px;
}
.foren-validity__chip--warn {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.foren-validity__chip--ok {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}

/* Diagnostics row */
.foren-diag-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

/* Table */
.foren-table-wrap {
  overflow-x: auto;
  max-height: 360px;
  overflow-y: auto;
}
.foren-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}
.foren-table th {
  padding: 9px 14px;
  text-align: left;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  background: rgba(var(--v-theme-on-surface), 0.02);
  position: sticky;
  top: 0;
}
.foren-table--compact th {
  padding: 7px 12px;
}
.foren-table__row td {
  padding: 8px 14px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.04);
  vertical-align: middle;
}
.foren-table--compact .foren-table__row td {
  padding: 7px 12px;
}
.foren-table__row:last-child td {
  border-bottom: none;
}

.foren-table__pid {
  color: #7c6af7;
  font-size: 0.75rem;
  white-space: nowrap;
}
.foren-table__name {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
}
.foren-table__meta {
  color: rgba(var(--v-theme-on-surface), 0.35);
  font-size: 0.72rem;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.foren-table__empty {
  text-align: center;
  padding: 32px;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-size: 0.8rem;
}

.foren-proc-mem {
  display: flex;
  flex-direction: column;
}
.foren-proc-mem__val {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.foren-proc-mem__val--high {
  font-size: 0.75rem;
  color: #f87171;
}

/* Logs */
.foren-logs {
  overflow-y: auto;
  max-height: 360px;
}
.foren-log {
  padding: 10px 16px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.04);
}
.foren-log:last-child {
  border-bottom: none;
}
.foren-log__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.foren-log__level {
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.foren-log__time {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
}
.foren-log__msg {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.65);
  line-height: 1.5;
}
.foren-logs__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 48px;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-size: 0.8rem;
}
.foren-logs__empty .mdi {
  font-size: 36px;
}

/* Deep discovery */
.foren-discovery-controls {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.foren-search {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 7px;
  padding: 4px 10px;
}
.foren-search__ico {
  font-size: 14px;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
.foren-search__input {
  background: none;
  border: none;
  outline: none;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.8);
  width: 180px;
}
.foren-search__input::placeholder {
  color: rgba(var(--v-theme-on-surface), 0.3);
}

.foren-empty {
  padding: 32px;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.3);
  font-size: 0.82rem;
}

/* Accordion panels */
.foren-panel {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
.foren-panel:last-child {
  border-bottom: none;
}

.foren-panel__header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  cursor: pointer;
  list-style: none;
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.65);
  user-select: none;
  transition: background 0.12s;
}
.foren-panel__header:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}
.foren-panel__header::-webkit-details-marker {
  display: none;
}

.foren-panel__ico {
  font-size: 14px;
  color: rgba(var(--v-theme-on-surface), 0.4);
}
details[open] .foren-panel__ico {
  color: #7c6af7;
}

.foren-panel__count {
  margin-left: auto;
  font-size: 0.65rem;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.4);
  padding: 1px 7px;
  border-radius: 10px;
}

.foren-panel__chevron {
  font-size: 16px;
  color: rgba(var(--v-theme-on-surface), 0.3);
  transition: transform 0.2s;
  margin-left: 4px;
}
details[open] .foren-panel__chevron {
  transform: rotate(180deg);
}

.foren-panel__body {
  background: rgba(var(--v-theme-on-surface), 0.01);
}

/* Key cell */
.foren-key-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.75);
}
.foren-key-ico {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.25);
}
.foren-key-path {
  font-size: 0.65rem;
  color: rgba(var(--v-theme-on-surface), 0.25);
  margin-top: 2px;
  padding-left: 19px;
}

/* Value colors */
.foren-val {
  font-size: 0.8rem;
  font-weight: 600;
}
.fv--null {
  color: rgba(var(--v-theme-on-surface), 0.25);
}
.fv--bool-true {
  color: #34d399;
}
.fv--bool-false {
  color: #f87171;
}
.fv--number {
  color: #7c6af7;
}
.fv--url {
  color: #60a5fa;
}
.fv--string {
  color: rgba(var(--v-theme-on-surface), 0.75);
}

/* Tags */
.foren-tag {
  display: inline-flex;
  font-size: 0.6rem;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-left: 3px;
}
.foren-tag--discovery {
  background: rgba(96, 165, 250, 0.1);
  color: #60a5fa;
}
.foren-tag--stress {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}

/* Buttons */
.foren-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.foren-btn--sm {
  padding: 5px 10px;
  font-size: 0.75rem;
}
.foren-btn--ghost {
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-color: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.foren-btn--ghost:hover {
  background: rgba(var(--v-theme-on-surface), 0.09);
}

/* System Events */
.foren-table-wrap--tall {
  max-height: 480px;
}
.foren-sysev-controls {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}
.foren-sysev-tabs {
  display: flex;
  gap: 2px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-radius: 7px;
  padding: 2px;
}
.foren-sysev-tab {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-size: 0.68rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.foren-sysev-tab:hover {
  color: rgba(var(--v-theme-on-surface), 0.7);
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.foren-sysev-tab--active {
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.85);
}
.foren-sysev-tab--err.foren-sysev-tab--active {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.foren-sysev-tab--warn.foren-sysev-tab--active {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.foren-sysev-tab--info.foren-sysev-tab--active {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}
.foren-sysev-tab__count {
  font-size: 0.6rem;
  opacity: 0.7;
}
.foren-severity-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 5px;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.foren-sysev-msg {
  font-size: 0.76rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  line-height: 1.5;
  max-width: 500px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Authentication & Security */
.foren-card__ico--amber {
  color: #fbbf24;
}
.foren-auth-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: 8px;
}
.foren-auth-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
}
.foren-auth-stat--success {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}
.foren-auth-stat--fail {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.foren-brute-alert {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  background: linear-gradient(
    135deg,
    rgba(248, 113, 113, 0.08),
    rgba(251, 191, 36, 0.06)
  );
  border-bottom: 1px solid rgba(248, 113, 113, 0.12);
}
.foren-brute-alert__ico {
  font-size: 22px;
  color: #f87171;
  flex-shrink: 0;
  animation: foren-pulse 1.4s ease-in-out infinite;
}
.foren-brute-alert__text {
  font-size: 0.82rem;
  color: rgba(var(--v-theme-on-surface), 0.75);
  line-height: 1.5;
}
.foren-brute-alert__text strong {
  color: #f87171;
}

/* Command History */
.foren-cmdhist {
  max-height: 480px;
  overflow-y: auto;
}
.foren-cmdhist-group {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
.foren-cmdhist-group:last-child {
  border-bottom: none;
}
.foren-cmdhist-group__hdr {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  cursor: pointer;
  list-style: none;
  font-size: 0.82rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.65);
  user-select: none;
  transition: background 0.12s;
}
.foren-cmdhist-group__hdr:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}
.foren-cmdhist-group__hdr::-webkit-details-marker {
  display: none;
}
.foren-cmdhist-group__ico {
  font-size: 18px;
  color: #7c6af7;
}
.foren-cmdhist-group__user {
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.85);
}
.foren-cmdhist-group__count {
  margin-left: auto;
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
}
.foren-cmdhist-group__body {
  padding: 0 18px 12px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}
.foren-cmd-line {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 5px 12px;
  border-radius: 5px;
  transition: background 0.1s;
}
.foren-cmd-line:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.foren-cmd-line__prompt {
  color: #34d399;
  font-family: "Fira Code", "Cascadia Code", "Consolas", monospace;
  font-size: 0.78rem;
  font-weight: 700;
  flex-shrink: 0;
  line-height: 1.6;
  user-select: none;
}
.foren-cmd-line__text {
  font-family: "Fira Code", "Cascadia Code", "Consolas", monospace;
  font-size: 0.76rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
  line-height: 1.6;
  word-break: break-all;
  background: none;
  padding: 0;
}

/* Responsive */
@media (max-width: 1100px) {
  .foren-diag-row {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 900px) {
  .foren-metrics-row {
    grid-template-columns: 1fr;
  }
  .foren-analysis-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 768px) {
  .foren-nav {
    flex-wrap: wrap;
    padding: 10px 16px;
    gap: 10px;
  }
  .foren-nav__title {
    font-size: 0.85rem;
    order: 1;
  }
  .foren-nav__actions {
    order: 2;
    margin-left: auto;
  }
  .foren-nav__device {
    order: 3;
    width: 100%;
    margin-left: 0;
    justify-content: center;
    border-left: none;
    padding: 6px;
  }
  .foren-body {
    padding: 12px;
  }
  .foren-discovery-controls {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    margin-top: 10px;
  }
  .foren-search {
    width: 100%;
  }
  .foren-search__input {
    width: 100%;
  }
}
@media (max-width: 480px) {
  .foren-nav__title span:not(.foren-nav__id, .foren-nav__ico) {
    display: none;
  }
  .foren-gauge-wrap {
    width: 140px;
    height: 140px;
  }
  .foren-gauge-val__num {
    font-size: 1.2rem;
  }
}
</style>

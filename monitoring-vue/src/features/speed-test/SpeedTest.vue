<template>
  <div class="speedtest-page px-6 py-6">
    <div class="d-flex align-center justify-space-between mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-2">Speed Test</h1>
        <p class="text-subtitle-1 text-medium-emphasis">
          Measure the network performance and latency across your monitoring stack.
        </p>
      </div>
    </div>

    <v-row>
      <!-- ── Left Column: Active Speedometer & Status ────────────────── -->
      <v-col cols="12" md="6" lg="5">
        <v-card class="speedometer-card elevation-2 pa-6 fill-height d-flex flex-column align-center justify-center">
          <!-- Circular SVG Speedometer Gauge -->
          <div class="speedometer-container position-relative">
            <svg class="speedometer-svg" viewBox="0 0 200 200">
              <!-- Background gauge track (270 degrees arc) -->
              <circle
                cx="100"
                cy="100"
                r="80"
                fill="transparent"
                stroke="rgba(var(--v-theme-on-surface), 0.08)"
                stroke-width="10"
                stroke-dasharray="376.99 502.65"
                stroke-dashoffset="0"
                stroke-linecap="round"
                transform="rotate(135 100 100)"
              />
              <!-- Active progress indicator -->
              <circle
                cx="100"
                cy="100"
                r="80"
                fill="transparent"
                :stroke="gaugeColor"
                stroke-width="12"
                stroke-dasharray="376.99 502.65"
                :stroke-dashoffset="gaugeDashoffset"
                stroke-linecap="round"
                transform="rotate(135 100 100)"
                class="progress-ring"
              />
            </svg>

            <!-- Digital Display Inside Gauge -->
            <div class="gauge-display-overlay d-flex flex-column align-center justify-center text-center">
              <v-icon :color="gaugeColor" size="32" class="mb-2">{{ phaseIcon }}</v-icon>
              <span class="gauge-phase text-uppercase font-weight-bold text-caption text-medium-emphasis mb-1">
                {{ phaseLabel }}
              </span>
              <span class="gauge-value font-weight-black line-height-1">
                {{ liveSpeed !== null ? Math.round(liveSpeed) : "--" }}
              </span>
              <span class="gauge-unit text-subtitle-2 font-weight-medium mt-1 text-medium-emphasis">
                {{ activePhase === 'ping' || activePhase === 'agent_ping' ? 'ms' : 'Mbps' }}
              </span>
            </div>
          </div>

          <!-- Active Test Status Indicators -->
          <div class="test-stages-timeline w-100 mt-6 px-4">
            <div class="d-flex align-center justify-space-between mb-2">
              <span class="text-caption font-weight-bold text-medium-emphasis">Test Stages</span>
              <span class="text-caption font-weight-bold text-primary" v-if="isTesting">In Progress...</span>
              <span class="text-caption font-weight-bold text-success" v-else-if="activePhase === 'complete'">Test Completed</span>
            </div>
            
            <div class="stages-grid">
              <div 
                class="stage-item d-flex align-center justify-space-between py-2 px-3 rounded-lg"
                :class="{ 
                  'stage-item--active': activePhase === 'ping',
                  'stage-item--completed': latencyUser !== null && latencyUser !== 'Err'
                }"
              >
                <div class="d-flex align-center">
                  <v-icon size="18" color="info" class="mr-2">mdi-network-ping</v-icon>
                  <span class="text-body-2 font-weight-medium">Browser Latency</span>
                </div>
                <span class="text-body-2 font-weight-bold">
                  {{ latencyUser !== null ? latencyUser + " ms" : "--" }}
                </span>
              </div>

              <div 
                class="stage-item d-flex align-center justify-space-between py-2 px-3 rounded-lg mt-2"
                :class="{ 
                  'stage-item--active': activePhase === 'download',
                  'stage-item--completed': downloadUser !== null && downloadUser !== 'Err'
                }"
              >
                <div class="d-flex align-center">
                  <v-icon size="18" color="success" class="mr-2">mdi-download-network-outline</v-icon>
                  <span class="text-body-2 font-weight-medium">Browser Download</span>
                </div>
                <span class="text-body-2 font-weight-bold">
                  {{ downloadUser !== null ? downloadUser + " Mbps" : "--" }}
                </span>
              </div>

              <div 
                class="stage-item d-flex align-center justify-space-between py-2 px-3 rounded-lg mt-2"
                :class="{ 
                  'stage-item--active': activePhase === 'upload',
                  'stage-item--completed': uploadUser !== null && uploadUser !== 'Err'
                }"
              >
                <div class="d-flex align-center">
                  <v-icon size="18" color="warning" class="mr-2">mdi-upload-network-outline</v-icon>
                  <span class="text-body-2 font-weight-medium">Browser Upload</span>
                </div>
                <span class="text-body-2 font-weight-bold">
                  {{ uploadUser !== null ? uploadUser + " Mbps" : "--" }}
                </span>
              </div>

              <div 
                v-if="selectedDevice"
                class="stage-item d-flex align-center justify-space-between py-2 px-3 rounded-lg mt-2"
                :class="{ 
                  'stage-item--active': activePhase === 'agent_test',
                  'stage-item--completed': downloadAgent !== null && downloadAgent !== 'Err'
                }"
              >
                <div class="d-flex align-center">
                  <v-icon size="18" color="secondary" class="mr-2">mdi-server-network</v-icon>
                  <span class="text-body-2 font-weight-medium">Node Agent Link</span>
                </div>
                <span class="text-body-2 font-weight-bold">
                  {{ downloadAgent !== null ? downloadAgent + " Mbps" : "--" }}
                </span>
              </div>
            </div>
          </div>

          <div class="w-100 text-center mt-6">
            <v-btn
              color="primary"
              size="large"
              rounded="pill"
              elevation="2"
              class="px-8 text-none font-weight-bold"
              :loading="isTesting"
              @click="runFullSpeedTest"
              prepend-icon="mdi-play-circle-outline"
            >
              Start Speed Test
            </v-btn>
          </div>
        </v-card>
      </v-col>

      <!-- ── Right Column: Graphs & Dashboard Cards ──────────────────── -->
      <v-col cols="12" md="6" lg="7" class="d-flex flex-column gap-6">
        <!-- Live Bandwidth Graph -->
        <v-card class="dashboard-card pa-6 flex-grow-1">
          <div class="d-flex align-center justify-space-between mb-4">
            <div>
              <div class="text-h6 font-weight-bold">Bandwidth Chart</div>
              <div class="text-caption text-medium-emphasis">Live transfer rate progression over time</div>
            </div>
            <v-chip size="small" variant="tonal" :color="chartStatusColor" class="font-weight-bold text-uppercase">
              {{ chartStatusLabel }}
            </v-chip>
          </div>

          <div class="chart-wrapper">
            <Line :data="chartData" :options="chartOptions" style="height: 250px;" />
          </div>
        </v-card>

        <!-- Secondary: Node Agent & Diagnostics -->
        <v-card class="dashboard-card pa-6">
          <div class="text-h6 font-weight-bold mb-2">Agent Sync Diagnostic</div>
          <div class="text-caption text-medium-emphasis mb-4">
            Test the connectivity speed between backend servers and remote client agents.
          </div>

          <div class="d-flex align-center gap-4 mb-4">
            <v-select
              v-model="selectedDevice"
              :items="agentDevices"
              item-title="name"
              item-value="id"
              label="Select Node Agent"
              variant="outlined"
              density="comfortable"
              hide-details
              clearable
              rounded="lg"
              prepend-inner-icon="mdi-server-network"
              :loading="isLoadingDevices"
              class="flex-grow-1"
            ></v-select>
          </div>

          <v-row class="mt-2">
            <v-col cols="4">
              <div class="metric-mini-card pa-3 rounded-xl border text-center">
                <v-icon color="info" size="20" class="mb-1">mdi-network-ping</v-icon>
                <div class="text-caption text-medium-emphasis">Latency</div>
                <div class="text-body-1 font-weight-bold mt-1">
                  {{ latencyAgent !== null ? latencyAgent + " ms" : "--" }}
                </div>
              </div>
            </v-col>
            <v-col cols="4">
              <div class="metric-mini-card pa-3 rounded-xl border text-center">
                <v-icon color="success" size="20" class="mb-1">mdi-download-network-outline</v-icon>
                <div class="text-caption text-medium-emphasis">Download</div>
                <div class="text-body-1 font-weight-bold mt-1">
                  {{ downloadAgent !== null ? downloadAgent + " Mbps" : "--" }}
                </div>
              </div>
            </v-col>
            <v-col cols="4">
              <div class="metric-mini-card pa-3 rounded-xl border text-center">
                <v-icon color="warning" size="20" class="mb-1">mdi-upload-network-outline</v-icon>
                <div class="text-caption text-medium-emphasis">Upload</div>
                <div class="text-body-1 font-weight-bold mt-1">
                  {{ uploadAgent !== null ? uploadAgent + " Mbps" : "--" }}
                </div>
              </div>
            </v-col>
          </v-row>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { Line } from "vue-chartjs";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import axios from "@utils/axios";
import { useMonitoringStore } from "@stores/monitoring";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const monitoringStore = useMonitoringStore();

const isTesting = ref(false);
const isLoadingDevices = ref(false);

const agentDevices = ref([]);
const selectedDevice = ref(null);

const activePhase = ref("idle"); // idle, ping, download, upload, agent_test, complete, error
const liveSpeed = ref(null);

const latencyUser = ref(null);
const downloadUser = ref(null);
const uploadUser = ref(null);

const latencyAgent = ref(null);
const downloadAgent = ref(null);
const uploadAgent = ref(null);

// Chart Data Points
const downloadPoints = ref([]);
const uploadPoints = ref([]);

const phaseLabel = computed(() => {
  switch (activePhase.value) {
    case "ping":
      return "Testing Latency";
    case "download":
      return "Downloading";
    case "upload":
      return "Uploading";
    case "agent_test":
      return "Agent sync";
    case "complete":
      return "Complete";
    case "error":
      return "Failed";
    default:
      return "Ready";
  }
});

const phaseIcon = computed(() => {
  switch (activePhase.value) {
    case "ping":
      return "mdi-network-ping";
    case "download":
      return "mdi-download-network-outline";
    case "upload":
      return "mdi-upload-network-outline";
    case "agent_test":
      return "mdi-server-network";
    case "complete":
      return "mdi-check-circle-outline";
    case "error":
      return "mdi-alert-circle-outline";
    default:
      return "mdi-speedometer";
  }
});

const gaugeColor = computed(() => {
  switch (activePhase.value) {
    case "ping":
      return "#2196F3"; // Blue
    case "download":
      return "#00E676"; // Neon Green
    case "upload":
      return "#FFD600"; // Neon Yellow
    case "agent_test":
      return "#E040FB"; // Purple
    case "complete":
      return "#00E676";
    case "error":
      return "#FF5252"; // Red
    default:
      return "rgba(var(--v-theme-on-surface), 0.12)";
  }
});

const gaugeDashoffset = computed(() => {
  const maxSpeed = 250; // Cap speedometer range at 250 Mbps
  const speed = liveSpeed.value || 0;
  const percentage = Math.min(100, (speed / maxSpeed) * 100);
  return 376.99 - (376.99 * percentage) / 100;
});

const chartStatusLabel = computed(() => {
  if (isTesting.value) {
    return activePhase.value;
  }
  return activePhase.value === "complete" ? "Test Completed" : "Idle";
});

const chartStatusColor = computed(() => {
  if (isTesting.value) {
    return activePhase.value === "download" ? "success" : activePhase.value === "upload" ? "warning" : "info";
  }
  return activePhase.value === "complete" ? "success" : "grey";
});

// Chart.js Reactivity Setup
const chartData = computed(() => {
  const maxLength = Math.max(downloadPoints.value.length, uploadPoints.value.length);
  const labels = Array.from({ length: maxLength }, (_, i) => (i * 0.2).toFixed(1) + "s");

  return {
    labels,
    datasets: [
      {
        label: "Download (Mbps)",
        data: downloadPoints.value.map((p) => p.y),
        borderColor: "#00E676",
        backgroundColor: "rgba(0, 230, 118, 0.08)",
        fill: true,
        tension: 0.4,
        borderWidth: 3,
        pointRadius: 0,
      },
      {
        label: "Upload (Mbps)",
        data: uploadPoints.value.map((p) => p.y),
        borderColor: "#FFD600",
        backgroundColor: "rgba(255, 214, 0, 0.08)",
        fill: true,
        tension: 0.4,
        borderWidth: 3,
        pointRadius: 0,
      },
    ],
  };
});

const chartOptions = computed(() => {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: "bottom",
        labels: {
          color: "rgba(var(--v-theme-on-surface), 0.7)",
          font: { weight: "600", size: 11 },
        },
      },
      tooltip: {
        mode: "index",
        intersect: false,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: "rgba(var(--v-theme-on-surface), 0.5)", font: { size: 10 } },
      },
      y: {
        min: 0,
        grid: { color: "rgba(var(--v-theme-on-surface), 0.08)" },
        ticks: { color: "rgba(var(--v-theme-on-surface), 0.5)", font: { size: 10 } },
      },
    },
  };
});

onMounted(async () => {
  isLoadingDevices.value = true;
  try {
    const res = await axios.get("/devices?limit=-1");
    const allDevices = res.data?.data || res.data || [];
    agentDevices.value = allDevices.filter((d) => d.connection_type === "local_agent");
  } catch (err) {
    console.error("Failed to load devices:", err);
  } finally {
    isLoadingDevices.value = false;
  }
});

const testUserToBackend = async () => {
  // 1. Latency Ping phase
  activePhase.value = "ping";
  liveSpeed.value = 0;
  try {
    const pings = [];
    for (let i = 0; i < 4; i++) {
      const start = performance.now();
      await axios.get("/tools/speedtest/ping");
      const elapsed = performance.now() - start;
      pings.push(elapsed);
      liveSpeed.value = elapsed;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    latencyUser.value = Math.round(pings.reduce((a, b) => a + b, 0) / pings.length);
  } catch (err) {
    latencyUser.value = "Err";
  }

  // 2. Download Speed phase
  activePhase.value = "download";
  liveSpeed.value = 0;
  downloadPoints.value = [];
  try {
    const size = 15728640; // 15MB file size
    const start = performance.now();
    
    await axios.get(`/tools/speedtest/download?size=${size}`, {
      responseType: "arraybuffer",
      onDownloadProgress: (progressEvent) => {
        if (progressEvent.loaded) {
          const elapsedSec = (performance.now() - start) / 1000;
          if (elapsedSec > 0.02) {
            const bits = progressEvent.loaded * 8;
            const speed = bits / elapsedSec / 1000000; // Convert to Mbps
            liveSpeed.value = speed;
            downloadPoints.value.push({ x: elapsedSec, y: speed });
          }
        }
      },
    });
    
    const finalDurationSec = (performance.now() - start) / 1000;
    downloadUser.value = ((size * 8) / finalDurationSec / 1000000).toFixed(2);
  } catch (err) {
    downloadUser.value = "Err";
  }

  // 3. Upload Speed phase
  activePhase.value = "upload";
  liveSpeed.value = 0;
  uploadPoints.value = [];
  try {
    const size = 7864320; // 7.5MB buffer size
    const buffer = new ArrayBuffer(size);
    const data = new Uint8Array(buffer);
    for (let i = 0; i < data.length; i++) data[i] = i % 256;

    const start = performance.now();
    await axios.post("/tools/speedtest/upload", buffer, {
      headers: { "Content-Type": "application/octet-stream" },
      onUploadProgress: (progressEvent) => {
        if (progressEvent.loaded) {
          const elapsedSec = (performance.now() - start) / 1000;
          if (elapsedSec > 0.02) {
            const bits = progressEvent.loaded * 8;
            const speed = bits / elapsedSec / 1000000;
            liveSpeed.value = speed;
            uploadPoints.value.push({ x: elapsedSec, y: speed });
          }
        }
      },
    });
    
    const finalDurationSec = (performance.now() - start) / 1000;
    uploadUser.value = ((size * 8) / finalDurationSec / 1000000).toFixed(2);
  } catch (err) {
    uploadUser.value = "Err";
  }
};

const testBackendToAgent = async () => {
  if (!selectedDevice.value) return;

  activePhase.value = "agent_test";
  liveSpeed.value = 0;
  
  // Animate speedometer mockup for visual feedback during Agent Test
  const mockAnim = setInterval(() => {
    liveSpeed.value = Math.random() * 40 + 20; // fluctuate around 20-60 Mbps
  }, 100);

  try {
    const res = await axios.post(`/devices/${selectedDevice.value}/speedtest`);
    const data = res.data?.data || res.data || res;

    latencyAgent.value = data.latency;
    downloadAgent.value = data.downloadMbps;
    uploadAgent.value = data.uploadMbps;

    // Use final download rate as display speed
    liveSpeed.value = data.downloadMbps;
  } catch (error) {
    latencyAgent.value = "Err";
    downloadAgent.value = "Err";
    uploadAgent.value = "Err";
    liveSpeed.value = 0;
    throw error;
  } finally {
    clearInterval(mockAnim);
  }
};

const runFullSpeedTest = async () => {
  isTesting.value = true;
  activePhase.value = "idle";
  liveSpeed.value = 0;

  latencyUser.value = null;
  downloadUser.value = null;
  uploadUser.value = null;
  latencyAgent.value = null;
  downloadAgent.value = null;
  uploadAgent.value = null;

  downloadPoints.value = [];
  uploadPoints.value = [];

  try {
    await testUserToBackend();

    if (selectedDevice.value) {
      await testBackendToAgent();
    }

    activePhase.value = "complete";
    liveSpeed.value = downloadUser.value ? Number(downloadUser.value) : 0;
    monitoringStore.showSnackbar("Speed test completed successfully", "success");
  } catch (error) {
    activePhase.value = "error";
    monitoringStore.showSnackbar("Failed to run full speed test", "error");
  } finally {
    isTesting.value = false;
  }
};
</script>

<style scoped>
.speedtest-page {
  max-width: 1200px;
  margin: 0 auto;
}

/* Glassmorphic cards */
.speedometer-card, .dashboard-card {
  background: rgba(var(--v-theme-surface), 0.7) !important;
  backdrop-filter: blur(12px) saturate(180%);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08) !important;
  border-radius: 20px !important;
}

/* Speedometer gauge layout */
.speedometer-container {
  width: 240px;
  height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.speedometer-svg {
  width: 100%;
  height: 100%;
}

.progress-ring {
  transition: stroke-dashoffset 0.15s ease-out, stroke 0.4s ease;
}

.gauge-display-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}

.gauge-value {
  font-size: 3.25rem;
}

.line-height-1 {
  line-height: 1;
}

/* Test Stages */
.stages-grid {
  display: flex;
  flex-direction: column;
}

.stage-item {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.04);
  transition: all 0.25s ease;
}

.stage-item--active {
  border-color: rgb(var(--v-theme-primary)) !important;
  background: rgba(var(--v-theme-primary), 0.04) !important;
  box-shadow: 0 0 10px rgba(var(--v-theme-primary), 0.15);
  animation: pulse-border 1.5s infinite;
}

.stage-item--completed {
  border-color: rgba(var(--v-theme-success), 0.3) !important;
  background: rgba(var(--v-theme-success), 0.02) !important;
}

.icon-ping { color: #2196F3; }
.icon-download { color: #00E676; }
.icon-upload { color: #FFD600; }
.icon-agent { color: #E040FB; }

.metric-mini-card {
  background: rgba(var(--v-theme-on-surface), 0.015);
  border-color: rgba(var(--v-theme-on-surface), 0.05) !important;
}

.chart-wrapper {
  position: relative;
  width: 100%;
  height: 250px;
}

@keyframes pulse-border {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}
</style>

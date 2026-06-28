<template>
  <div class="page-container">
    <div class="d-flex align-center justify-space-between mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-2">Speed Test</h1>
        <p class="text-subtitle-1 text-grey-darken-1">
          Measure the connection speed across your entire monitoring stack.
        </p>
      </div>
    </div>

    <!-- Frontend <-> Backend -->
    <h3 class="text-subtitle-1 font-weight-bold mt-6 mb-2 text-grey-darken-1">
      1. Browser ⇄ Backend Server
    </h3>
    <v-card variant="outlined" class="mb-6">
      <v-card-text>
        <div class="d-flex align-center justify-space-between flex-wrap gap-4">
          <div class="stat-box">
            <v-icon size="32" color="info" class="mb-2"
              >mdi-network-ping</v-icon
            >
            <div class="text-subtitle-2 text-grey">Latency</div>
            <div class="text-h4 font-weight-bold">
              {{ latencyUser !== null ? latencyUser + " ms" : "--" }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="success" class="mb-2"
              >mdi-download-network-outline</v-icon
            >
            <div class="text-subtitle-2 text-grey">Download</div>
            <div class="text-h4 font-weight-bold">
              {{ downloadUser !== null ? downloadUser + " Mbps" : "--" }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="warning" class="mb-2"
              >mdi-upload-network-outline</v-icon
            >
            <div class="text-subtitle-2 text-grey">Upload</div>
            <div class="text-h4 font-weight-bold">
              {{ uploadUser !== null ? uploadUser + " Mbps" : "--" }}
            </div>
          </div>
        </div>
      </v-card-text>
    </v-card>

    <!-- Backend <-> Agent -->
    <h3 class="text-subtitle-1 font-weight-bold mt-6 mb-2 text-grey-darken-1">
      2. Backend Server ⇄ Node Agent
    </h3>
    <v-card variant="outlined">
      <v-card-text>
        <div class="mb-6">
          <v-select
            v-model="selectedDevice"
            :items="agentDevices"
            item-title="name"
            item-value="id"
            label="Select a Node Agent to test (Optional)"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
            prepend-inner-icon="mdi-server-network"
            :loading="isLoadingDevices"
          ></v-select>
        </div>

        <div
          class="d-flex align-center justify-space-between flex-wrap gap-4"
          :class="{ 'opacity-50': !selectedDevice }"
        >
          <div class="stat-box">
            <v-icon size="32" color="info" class="mb-2"
              >mdi-network-ping</v-icon
            >
            <div class="text-subtitle-2 text-grey">Latency</div>
            <div class="text-h4 font-weight-bold">
              {{ latencyAgent !== null ? latencyAgent + " ms" : "--" }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="success" class="mb-2"
              >mdi-download-network-outline</v-icon
            >
            <div class="text-subtitle-2 text-grey">Download</div>
            <div class="text-h4 font-weight-bold">
              {{ downloadAgent !== null ? downloadAgent + " Mbps" : "--" }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="warning" class="mb-2"
              >mdi-upload-network-outline</v-icon
            >
            <div class="text-subtitle-2 text-grey">Upload</div>
            <div class="text-h4 font-weight-bold">
              {{ uploadAgent !== null ? uploadAgent + " Mbps" : "--" }}
            </div>
          </div>
        </div>
      </v-card-text>
    </v-card>

    <div class="mt-8 text-center">
      <v-btn
        color="primary"
        size="large"
        rounded="pill"
        :loading="isTesting"
        @click="runFullSpeedTest"
        prepend-icon="mdi-play-circle-outline"
      >
        Start Full Speed Test
      </v-btn>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import axios from "@utils/axios";
import { useMonitoringStore } from "@stores/monitoring";

const monitoringStore = useMonitoringStore();

const isTesting = ref(false);
const isLoadingDevices = ref(false);

const agentDevices = ref([]);
const selectedDevice = ref(null);

const latencyUser = ref(null);
const downloadUser = ref(null);
const uploadUser = ref(null);

const latencyAgent = ref(null);
const downloadAgent = ref(null);
const uploadAgent = ref(null);

onMounted(async () => {
  isLoadingDevices.value = true;
  try {
    const res = await axios.get("/devices?limit=-1");
    const allDevices = res.data?.data || res.data || [];
    agentDevices.value = allDevices.filter(
      (d) => d.connection_type === "local_agent",
    );
  } catch (err) {
    console.error("Failed to load devices:", err);
  } finally {
    isLoadingDevices.value = false;
  }
});

const testUserToBackend = async () => {
  try {
    const pings = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      await axios.get("/tools/speedtest/ping");
      pings.push(performance.now() - start);
    }
    latencyUser.value = Math.round(
      pings.reduce((a, b) => a + b, 0) / pings.length,
    );
  } catch (err) {
    latencyUser.value = "Err";
  }

  try {
    const size = 10485760;
    const start = performance.now();
    await axios.get(`/tools/speedtest/download?size=${size}`, {
      responseType: "arraybuffer",
    });
    const durationSec = (performance.now() - start) / 1000;
    const bits = size * 8;
    downloadUser.value = (bits / durationSec / 1000000).toFixed(2);
  } catch (err) {
    downloadUser.value = "Err";
  }

  try {
    const size = 5242880;
    const buffer = new ArrayBuffer(size);
    const data = new Uint8Array(buffer);
    for (let i = 0; i < data.length; i++) data[i] = i % 256;

    const start = performance.now();
    await axios.post("/tools/speedtest/upload", buffer, {
      headers: { "Content-Type": "application/octet-stream" },
    });
    const durationSec = (performance.now() - start) / 1000;
    const bits = size * 8;
    uploadUser.value = (bits / durationSec / 1000000).toFixed(2);
  } catch (err) {
    uploadUser.value = "Err";
  }
};

const testBackendToAgent = async () => {
  if (!selectedDevice.value) {
    latencyAgent.value = "--";
    downloadAgent.value = "--";
    uploadAgent.value = "--";
    return;
  }

  try {
    const res = await axios.post(`/devices/${selectedDevice.value}/speedtest`);
    const data = res.data?.data || res.data || res;

    latencyAgent.value = data.latency;
    downloadAgent.value = data.downloadMbps;
    uploadAgent.value = data.uploadMbps;
  } catch (error) {
    latencyAgent.value = "Err";
    downloadAgent.value = "Err";
    uploadAgent.value = "Err";
    throw error;
  }
};

const runFullSpeedTest = async () => {
  isTesting.value = true;

  latencyUser.value = null;
  downloadUser.value = null;
  uploadUser.value = null;
  latencyAgent.value = null;
  downloadAgent.value = null;
  uploadAgent.value = null;

  try {
    await testUserToBackend();

    if (selectedDevice.value) {
      await testBackendToAgent();
    }

    monitoringStore.showSnackbar(
      "Speed test completed successfully",
      "success",
    );
  } catch (error) {
    monitoringStore.showSnackbar("Failed to run full speed test", "error");
  } finally {
    isTesting.value = false;
  }
};
</script>

<style scoped>
.page-container {
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
}
.stat-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-width: 120px;
}
.opacity-50 {
  opacity: 0.5;
}
</style>

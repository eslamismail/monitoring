<template>
  <div class="speedtest-container">
    <div class="header">
      <h2 class="text-h6 font-weight-bold d-flex align-center">
        <v-icon color="primary" class="mr-2">mdi-speedometer</v-icon>
        Agent Speed Test
      </h2>
      <p class="text-caption text-grey">
        Measures the connection speed directly between this browser and the Node Agent.
      </p>
    </div>

    <v-card class="mt-4" variant="outlined">
      <v-card-text>
        <div class="d-flex align-center justify-space-between flex-wrap gap-4">
          <div class="stat-box">
            <v-icon size="32" color="info" class="mb-2">mdi-network-ping</v-icon>
            <div class="text-subtitle-2 text-grey">Latency</div>
            <div class="text-h4 font-weight-bold">
              {{ latency !== null ? latency + ' ms' : '--' }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="success" class="mb-2">mdi-download-network-outline</v-icon>
            <div class="text-subtitle-2 text-grey">Download</div>
            <div class="text-h4 font-weight-bold">
              {{ downloadMbps !== null ? downloadMbps + ' Mbps' : '--' }}
            </div>
          </div>

          <v-divider vertical class="mx-4 hidden-sm-and-down"></v-divider>

          <div class="stat-box">
            <v-icon size="32" color="warning" class="mb-2">mdi-upload-network-outline</v-icon>
            <div class="text-subtitle-2 text-grey">Upload</div>
            <div class="text-h4 font-weight-bold">
              {{ uploadMbps !== null ? uploadMbps + ' Mbps' : '--' }}
            </div>
          </div>
        </div>

        <div class="mt-6 text-center">
          <v-btn
            color="primary"
            size="large"
            rounded="pill"
            :loading="isTesting"
            @click="runSpeedTest"
            prepend-icon="mdi-play-circle-outline"
          >
            Start Speed Test
          </v-btn>
        </div>
      </v-card-text>
    </v-card>
  </div>
</template>

<script setup>
import { ref, inject } from 'vue';
import axios from '@utils/axios';
import { useMonitoringStore } from '@stores/monitoring';

const { device } = inject('deviceContext');
const monitoringStore = useMonitoringStore();

const isTesting = ref(false);
const latency = ref(null);
const downloadMbps = ref(null);
const uploadMbps = ref(null);

const runSpeedTest = async () => {
  if (!device.value || device.value.connection_type !== 'local_agent') return;
  
  isTesting.value = true;
  latency.value = null;
  downloadMbps.value = null;
  uploadMbps.value = null;
  
  try {
    const res = await axios.post(`/devices/${device.value.id}/speedtest`);
    const data = res.data?.data || res.data || res;
    
    latency.value = data.latency;
    downloadMbps.value = data.downloadMbps;
    uploadMbps.value = data.uploadMbps;
  } catch (error) {
    console.error('Speed test failed:', error);
    latency.value = 'Err';
    downloadMbps.value = 'Err';
    uploadMbps.value = 'Err';
    monitoringStore.showSnackbar('Failed to run speed test', 'error');
  } finally {
    isTesting.value = false;
  }
};
</script>

<style scoped>
.speedtest-container {
  padding: 16px;
}
.stat-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-width: 120px;
}
</style>

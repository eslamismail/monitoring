<script setup>
import { ref, computed, watch } from "vue";
import moment from "moment";

const props = defineProps({
  networkMetrics: { type: Object, default: () => ({}) },
});

const lastUpdate = ref(moment());
const previousMetrics = ref({});
const bandwidths = ref({});

const formatTraffic = (bytesPerSecond) => {
  if (!bytesPerSecond) return "0 bps";
  const bits = bytesPerSecond * 8;
  if (bits >= 1000000000) return (bits / 1000000000).toFixed(2) + " Gbps";
  if (bits >= 1000000) return (bits / 1000000).toFixed(2) + " Mbps";
  if (bits >= 1000) return (bits / 1000).toFixed(2) + " Kbps";
  return bits.toFixed(0) + " bps";
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return "0.0 MB";
  const k = 1024;
  const m = k * k;
  const g = m * k;
  const t = g * k;
  if (bytes >= t) return (bytes / t).toFixed(2) + " TB";
  if (bytes >= g) return (bytes / g).toFixed(2) + " GB";
  if (bytes >= m) return (bytes / m).toFixed(1) + " MB";
  if (bytes >= k) return (bytes / k).toFixed(1) + " KB";
  return bytes.toFixed(0) + " B";
};

watch(
  () => props.networkMetrics,
  (newMetrics) => {
    const now = moment();
    const timeDiff = (now.valueOf() - lastUpdate.value.valueOf()) / 1000;
    if (timeDiff <= 0) return;

    const newBandwidths = { ...bandwidths.value };
    Object.entries(newMetrics).forEach(([ifaceName, stats]) => {
      const prev = previousMetrics.value[ifaceName];
      if (prev) {
        const calculateRate = (current, previous) => {
          let diff = current - previous;
          if (diff < 0) diff = 4294967295 - previous + current;
          return diff / timeDiff;
        };
        if (!newBandwidths[ifaceName]) newBandwidths[ifaceName] = {};
        newBandwidths[ifaceName].in = calculateRate(
          stats.in?.value,
          prev.in?.value,
        );
        newBandwidths[ifaceName].out = calculateRate(
          stats.out?.value,
          prev.out?.value,
        );
      }
    });

    bandwidths.value = newBandwidths;
    previousMetrics.value = JSON.parse(JSON.stringify(newMetrics));
    lastUpdate.value = now;
  },
  { deep: true },
);

const interfaces = computed(() => Object.keys(props.networkMetrics).sort());
</script>

<template>
  <v-card variant="outlined" class="mt-4">
    <v-table density="comfortable">
      <thead>
        <tr>
          <th>Interface</th>
          <th class="text-center">Status</th>
          <th class="text-right">Incoming (RX)</th>
          <th class="text-right">Outgoing (TX)</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="interfaces.length === 0">
          <td colspan="4" class="text-center py-4">No interfaces detected</td>
        </tr>
        <tr v-for="iface in interfaces" :key="iface">
          <td class="font-weight-medium">
            <v-icon start color="primary">mdi-lan</v-icon>{{ iface }}
          </td>
          <td class="text-center">
            <v-chip
              :color="
                networkMetrics[iface].in?.metadata?.status === 'up'
                  ? 'success'
                  : 'error'
              "
              size="x-small"
            >
              {{ networkMetrics[iface].in?.metadata?.status || "unknown" }}
            </v-chip>
          </td>
          <td class="text-right">
            <div class="d-flex flex-column align-end">
              <span class="text-body-2 font-weight-bold">{{
                formatTraffic(bandwidths[iface]?.in)
              }}</span>
              <span class="text-caption text-medium-emphasis"
                >Total: {{ formatBytes(networkMetrics[iface].in?.value) }}</span
              >
            </div>
          </td>
          <td class="text-right">
            <div class="d-flex flex-column align-end">
              <span class="text-body-2 font-weight-bold">{{
                formatTraffic(bandwidths[iface]?.out)
              }}</span>
              <span class="text-caption text-medium-emphasis"
                >Total:
                {{ formatBytes(networkMetrics[iface].out?.value) }}</span
              >
            </div>
          </td>
        </tr>
      </tbody>
    </v-table>
  </v-card>
</template>

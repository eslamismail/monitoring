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

  if (bits >= 1_000_000_000) return (bits / 1_000_000_000).toFixed(2) + " Gbps";
  if (bits >= 1_000_000) return (bits / 1_000_000).toFixed(2) + " Mbps";
  if (bits >= 1_000) return (bits / 1_000).toFixed(2) + " Kbps";

  return bits.toFixed(0) + " bps";
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(2) + " " + sizes[i];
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

      const calculateRate = (current, previous) => {
        if (!prev) return 0;
        let diff = current - previous;
        if (diff < 0) diff = 4294967295 - previous + current;
        return diff / timeDiff;
      };

      newBandwidths[ifaceName] = {
        in: calculateRate(stats.in?.value, prev?.in?.value),
        out: calculateRate(stats.out?.value, prev?.out?.value),
      };
    });

    bandwidths.value = newBandwidths;
    previousMetrics.value = JSON.parse(JSON.stringify(newMetrics));
    lastUpdate.value = now;
  },
  { deep: true },
);

const interfaces = computed(() =>
  Object.keys(props.networkMetrics || {}).sort(),
);

const getStatus = (iface) =>
  props.networkMetrics?.[iface]?.in?.metadata?.status || "unknown";
</script>

<template>
  <div class="net-wrap">
    <!-- Header -->
    <div class="net-header">
      <div class="net-title">
        <v-icon size="18" class="mr-2">mdi-lan</v-icon>
        Network Interfaces
      </div>

      <v-chip size="small" color="primary" variant="tonal">
        {{ interfaces.length }}
      </v-chip>
    </div>

    <!-- Empty -->
    <v-card v-if="interfaces.length === 0" class="net-empty" variant="outlined">
      <v-icon size="36">mdi-lan-disconnect</v-icon>
      <div class="mt-2">No interfaces detected</div>
    </v-card>

    <!-- Grid -->
    <div v-else class="net-grid">
      <v-card
        v-for="iface in interfaces"
        :key="iface"
        class="net-card"
        :class="getStatus(iface) === 'up' ? 'is-up' : 'is-down'"
        variant="outlined"
      >
        <!-- Top -->
        <div class="net-card-top">
          <div class="net-icon">
            <v-icon size="16">mdi-ethernet</v-icon>
          </div>

          <div class="net-name">
            {{ iface }}
          </div>

          <v-chip
            size="x-small"
            :color="getStatus(iface) === 'up' ? 'success' : 'error'"
            variant="tonal"
          >
            {{ getStatus(iface) }}
          </v-chip>
        </div>

        <!-- Stats -->
        <div class="net-stats">
          <!-- RX -->
          <div class="net-box">
            <div class="net-label">
              <v-icon size="12" color="success" class="mr-1"
                >mdi-arrow-down</v-icon
              >
              RX
            </div>

            <div class="net-value">
              {{ formatTraffic(bandwidths[iface]?.in) }}
            </div>

            <div class="net-sub">
              {{ formatBytes(networkMetrics?.[iface]?.in?.value) }}
            </div>
          </div>

          <div class="net-divider"></div>

          <!-- TX -->
          <div class="net-box">
            <div class="net-label">
              <v-icon size="12" color="warning" class="mr-1"
                >mdi-arrow-up</v-icon
              >
              TX
            </div>

            <div class="net-value">
              {{ formatTraffic(bandwidths[iface]?.out) }}
            </div>

            <div class="net-sub">
              {{ formatBytes(networkMetrics?.[iface]?.out?.value) }}
            </div>
          </div>
        </div>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.net-wrap {
  padding: 4px;
}

/* Header */
.net-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.net-title {
  display: flex;
  align-items: center;
  font-weight: 700;
  font-size: 0.85rem;
  opacity: 0.8;
}

/* Empty */
.net-empty {
  padding: 40px;
  text-align: center;
  opacity: 0.6;
  border-radius: 14px;
}

/* Grid */
.net-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

/* Card */
.net-card {
  border-radius: 14px;
  padding: 12px;
  transition: 0.2s ease;
}

.net-card:hover {
  transform: translateY(-2px);
}

.net-card.is-up {
  border-left: 4px solid #22c55e;
}

.net-card.is-down {
  border-left: 4px solid #ef4444;
}

/* Top row */
.net-card-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.net-icon {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-primary), 0.08);
}

.net-name {
  flex: 1;
  font-family: monospace;
  font-size: 0.85rem;
  font-weight: 700;
}

/* Stats */
.net-stats {
  display: flex;
  align-items: center;
}

.net-box {
  flex: 1;
}

.net-divider {
  width: 1px;
  height: 40px;
  background: rgba(0, 0, 0, 0.08);
  margin: 0 10px;
}

/* Labels */
.net-label {
  font-size: 0.65rem;
  opacity: 0.5;
  display: flex;
  align-items: center;
  text-transform: uppercase;
}

.net-value {
  font-size: 0.95rem;
  font-weight: 800;
  margin-top: 2px;
}

.net-sub {
  font-size: 0.65rem;
  opacity: 0.4;
}
</style>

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
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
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
  <div>
    <!-- Section header -->
    <div class="net-header">
      <span class="net-header__title">
        <v-icon size="15" class="mr-1">mdi-lan</v-icon>
        Network Interfaces
      </span>
      <span class="net-header__count">{{ interfaces.length }}</span>
    </div>

    <!-- Empty state -->
    <div v-if="interfaces.length === 0" class="net-empty">
      <v-icon size="28" class="mb-2">mdi-lan-disconnect</v-icon>
      No interfaces detected
    </div>

    <!-- Interface cards -->
    <div v-else class="net-grid">
      <div
        v-for="iface in interfaces"
        :key="iface"
        class="net-card"
        :class="
          networkMetrics[iface].in?.metadata?.status === 'up'
            ? 'net-card--up'
            : 'net-card--down'
        "
      >
        <!-- Card header row -->
        <div class="net-card__head">
          <div class="net-card__icon">
            <v-icon size="16">mdi-ethernet</v-icon>
          </div>
          <span class="net-card__name">{{ iface }}</span>
          <span
            class="net-card__status"
            :class="
              networkMetrics[iface].in?.metadata?.status === 'up'
                ? 'net-card__status--up'
                : 'net-card__status--down'
            "
          >
            <span class="net-card__status-dot"></span>
            {{ networkMetrics[iface].in?.metadata?.status || "unknown" }}
          </span>
        </div>

        <!-- RX / TX stats -->
        <div class="net-card__stats">
          <!-- RX -->
          <div class="net-stat">
            <div class="net-stat__label">
              <v-icon size="12" class="mr-1" color="success"
                >mdi-arrow-down</v-icon
              >
              Incoming (RX)
            </div>
            <div class="net-stat__rate">
              {{ formatTraffic(bandwidths[iface]?.in) }}
            </div>
            <div class="net-stat__total">
              Total: {{ formatBytes(networkMetrics[iface].in?.value) }}
            </div>
          </div>

          <div class="net-stat-divider"></div>

          <!-- TX -->
          <div class="net-stat">
            <div class="net-stat__label">
              <v-icon size="12" class="mr-1" color="warning"
                >mdi-arrow-up</v-icon
              >
              Outgoing (TX)
            </div>
            <div class="net-stat__rate">
              {{ formatTraffic(bandwidths[iface]?.out) }}
            </div>
            <div class="net-stat__total">
              Total: {{ formatBytes(networkMetrics[iface].out?.value) }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.net-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.net-header__title {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  display: flex;
  align-items: center;
}
.net-header__count {
  font-size: 0.68rem;
  font-weight: 800;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  padding: 1px 8px;
  border-radius: 100px;
}

.net-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 14px;
}

.net-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}

.net-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
  transition: border-color 0.15s;
}
.net-card--up {
  border-left: 3px solid #10b981;
}
.net-card--down {
  border-left: 3px solid #f87171;
}
.net-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.2);
}

.net-card__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.net-card__icon {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.net-card__name {
  flex: 1;
  font-size: 0.85rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-family: monospace;
}

.net-card__status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 2px 8px;
  border-radius: 6px;
}
.net-card__status--up {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}
.net-card__status--down {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}

.net-card__status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.net-card__stats {
  display: flex;
  align-items: stretch;
  padding: 14px 16px;
  gap: 0;
}

@media (max-width: 480px) {
  .net-card__stats {
    flex-direction: column;
    gap: 16px;
  }
}

.net-stat {
  flex: 1;
}

.net-stat-divider {
  width: 1px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  margin: 0 14px;
}

@media (max-width: 480px) {
  .net-stat-divider {
    display: none;
  }
}

.net-stat__label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  display: flex;
  align-items: center;
  margin-bottom: 6px;
}

.net-stat__rate {
  font-size: 0.95rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-variant-numeric: tabular-nums;
  margin-bottom: 3px;
}

.net-stat__total {
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
}
</style>

<script setup>
import { inject, ref } from "vue";
import { Line } from "vue-chartjs";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { formatValue, formatDiskSpace } from "@utils/format";
import { useRouter } from "vue-router";
import moment from "moment";
import axios from "@utils/axios";
import { useMonitoringStore } from "@stores/monitoring";

const monitoringStore = useMonitoringStore();
const isHeavyLogging = ref(false);

const {
  liveLatestMetrics,
  cpuChartData,
  memoryChartData,
  activeUsersChartData,
  deviceChartOptions,
  activeUsersChartOptions,
  liveIncidents,
  isPolling,
  pollNow,
  device,
} = inject("deviceContext");

const triggerHeavyLog = async () => {
  isHeavyLogging.value = true;
  try {
    const res = await axios.post(
      `/devices/${device.value.id}/trigger-heavy-log`,
    );
    monitoringStore.showSnackbar(
      res.message || "Heavy log triggered successfully",
      "success",
    );
  } catch (err) {
    monitoringStore.showSnackbar(
      err.response?.data?.message || "Failed to trigger heavy log",
      "error",
    );
  } finally {
    isHeavyLogging.value = false;
  }
};

const router = useRouter();
const { getMetricColor, getSeverityIcon } = useDeviceStatus();

const formatRelativeTime = (time) => moment(time).fromNow();
</script>

<template>
  <div class="ov-container">
    <!-- Toolbar -->
    <div class="ov-toolbar">
      <span class="ov-toolbar__title">
        <v-icon size="15" class="mr-1">mdi-chart-areaspline</v-icon>
        Live Metrics
      </span>

      <div class="d-flex align-center" style="gap: 8px">
        <v-btn
          variant="tonal"
          color="warning"
          size="small"
          rounded="lg"
          :loading="isHeavyLogging"
          @click="triggerHeavyLog"
          class="ov-toolbar__btn"
        >
          <v-icon start size="13">mdi-file-document-multiple-outline</v-icon>
          Heavy Log
        </v-btn>

        <v-btn
          variant="tonal"
          size="small"
          rounded="lg"
          :loading="isPolling"
          @click="pollNow"
          class="ov-toolbar__btn"
        >
          <v-icon start size="13">mdi-refresh</v-icon>
          Poll Now
        </v-btn>
      </div>
    </div>

    <!-- CPU -->
    <div class="metric-card">
      <div class="metric-card__header">
        <div class="metric-card__icon metric-card__icon--cpu">
          <v-icon size="14">mdi-cpu-64-bit</v-icon>
        </div>

        <div class="metric-card__info">
          <div class="metric-card__label">CPU Load</div>
          <div
            class="metric-card__value"
            :class="`metric-card__value--${getMetricColor(parseFloat(liveLatestMetrics.cpu?.value))}`"
          >
            {{ formatValue("cpu", liveLatestMetrics.cpu?.value) }}
          </div>
        </div>

        <div class="metric-card__bar-wrap">
          <div class="metric-bar">
            <div
              class="metric-bar__fill"
              :style="{
                width: `${Math.min(parseFloat(liveLatestMetrics.cpu?.value || 0), 100)}%`,
              }"
            />
          </div>
        </div>
      </div>

      <div class="metric-card__chart">
        <Line :data="cpuChartData" :options="deviceChartOptions" />
      </div>
    </div>

    <!-- Memory -->
    <div class="metric-card">
      <div class="metric-card__header">
        <div class="metric-card__icon metric-card__icon--memory">
          <v-icon size="14">mdi-memory</v-icon>
        </div>

        <div class="metric-card__info">
          <div class="metric-card__label">Memory Usage</div>
          <div
            class="metric-card__value"
            :class="`metric-card__value--${getMetricColor(parseFloat(liveLatestMetrics.memory?.value))}`"
          >
            {{ formatValue("memory", liveLatestMetrics.memory?.value) }}
          </div>
        </div>

        <div class="metric-card__bar-wrap">
          <div class="metric-bar">
            <div
              class="metric-bar__fill"
              :style="{
                width: `${Math.min(parseFloat(liveLatestMetrics.memory?.value || 0), 100)}%`,
              }"
            />
          </div>
        </div>
      </div>

      <div class="metric-card__chart">
        <Line :data="memoryChartData" :options="deviceChartOptions" />
      </div>
    </div>

    <!-- Active Users -->
    <div class="metric-card">
      <div class="metric-card__header">
        <div class="metric-card__icon metric-card__icon--users">
          <v-icon size="14">mdi-account-multiple</v-icon>
        </div>

        <div class="metric-card__info">
          <div class="metric-card__label">Active Connections</div>
          <div class="metric-card__value">
            {{ liveLatestMetrics.active_users?.value || 0 }}
          </div>
        </div>
      </div>

      <div class="metric-card__chart">
        <Line :data="activeUsersChartData" :options="activeUsersChartOptions" />
      </div>
    </div>

    <!-- Disk -->
    <div class="metric-card">
      <div class="metric-card__section-title">
        <v-icon size="14" class="mr-1">mdi-harddisk</v-icon>
        Disk Partitions
      </div>

      <div class="disk-grid">
        <div
          v-for="(diskData, diskName) in liveLatestMetrics.disk"
          :key="diskName"
          class="disk-item"
        >
          <div class="disk-item__top">
            <span>{{ diskName }}</span>
            <span>{{ formatValue("disk", diskData.value) }}</span>
          </div>

          <div class="metric-bar">
            <div
              class="metric-bar__fill"
              :style="{
                width: `${Math.min(parseFloat(diskData.value), 100)}%`,
              }"
            />
          </div>

          <div class="disk-item__space">
            {{ formatDiskSpace(diskData.metadata) }}
          </div>
        </div>
      </div>
    </div>

    <!-- Incidents -->
    <div class="metric-card">
      <div class="metric-card__section-title">
        <v-icon size="14" class="mr-1">mdi-alert-circle-outline</v-icon>
        Recent Incidents
      </div>

      <div class="incidents">
        <div
          v-for="inc in liveIncidents.slice(0, 5)"
          :key="inc.id"
          class="incident cursor-pointer"
          @click="
            router.push({ name: 'incidents.show', params: { id: inc.id } })
          "
        >
          <v-icon size="12">{{ getSeverityIcon(inc.severity) }}</v-icon>

          <div class="incident__body">
            <div class="incident__msg">{{ inc.message }}</div>
            <div class="incident__time">
              {{ formatRelativeTime(inc.triggered_at) }}
            </div>
          </div>

          <span class="incident__status">
            {{ inc.status }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Container */
.ov-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* Toolbar */
.ov-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 600px) {
  .ov-toolbar {
    flex-direction: column;
    align-items: flex-start;
  }
}

/* Card */
.metric-card {
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}

/* Header responsive FIX */
.metric-card__header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  flex-wrap: wrap;
}

@media (max-width: 600px) {
  .metric-card__header {
    display: grid;
    grid-template-columns: 40px 1fr;
    row-gap: 8px;
  }
  .metric-card__bar-wrap {
    grid-column: 1 / -1;
  }
}

/* Icon */
.metric-card__icon {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
}

/* Text */
.metric-card__label {
  font-size: 11px;
  opacity: 0.5;
}

.metric-card__value {
  font-size: 18px;
  font-weight: 800;
}

/* Bar */
.metric-bar {
  height: 5px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 999px;
  overflow: hidden;
}

.metric-bar__fill {
  height: 100%;
  transition: width 0.5s ease;
  background: #10b981;
}

/* Chart responsive FIX */
.metric-card__chart {
  height: 220px;
  padding: 10px 12px;
}

@media (max-width: 768px) {
  .metric-card__chart {
    height: 170px;
  }
}
@media (max-width: 480px) {
  .metric-card__chart {
    height: 140px;
  }
}

/* Disk responsive grid FIX */
.disk-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
  padding: 10px;
}

.disk-item {
  padding: 10px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.disk-item__top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}

.disk-item__space {
  font-size: 11px;
  opacity: 0.5;
  margin-top: 6px;
}

/* Incidents */
.incidents {
  display: flex;
  flex-direction: column;
}

.incident {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  transition: all 0.2s ease;
}

.incident:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.incident__body {
  flex: 1;
  min-width: 0;
}

.incident__msg {
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.incident__time {
  font-size: 11px;
  opacity: 0.5;
}

.incident__status {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
}
</style>

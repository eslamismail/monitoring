<script setup>
import { inject } from "vue";
import { Line } from "vue-chartjs";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { formatValue, formatDiskSpace } from "@utils/format";
import { useRouter } from "vue-router";
import moment from "moment";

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

const router = useRouter();
const { getMetricColor, getSeverityColor, getSeverityIcon } = useDeviceStatus();

const formatRelativeTime = (time) => moment(time).fromNow();
</script>

<template>
  <div>
    <!-- ─── Toolbar ────────────────────────────────────── -->
    <div class="ov-toolbar">
      <span class="ov-toolbar__title">
        <v-icon size="15" class="mr-1">mdi-chart-areaspline</v-icon>
        Live Metrics
      </span>
      <v-btn
        variant="tonal"
        size="small"
        rounded="lg"
        :loading="isPolling"
        @click="pollNow"
      >
        <v-icon start size="13">mdi-refresh</v-icon>Poll Now
      </v-btn>
    </div>

    <!-- ─── CPU chart ─────────────────────────────────── -->
    <div class="metric-card mb-4">
      <div class="metric-card__header">
        <div class="metric-card__icon metric-card__icon--cpu">
          <v-icon size="14">mdi-cpu-64-bit</v-icon>
        </div>
        <div>
          <div class="metric-card__label">CPU Load</div>
          <div
            class="metric-card__value"
            :class="`metric-card__value--${getMetricColor(parseFloat(liveLatestMetrics.cpu?.value))}`"
          >
            {{ formatValue("cpu", liveLatestMetrics.cpu?.value) }}
          </div>
        </div>
        <div class="metric-card__bar-wrap" v-if="liveLatestMetrics.cpu">
          <div class="metric-card__bar">
            <div
              class="metric-card__bar-fill"
              :class="`metric-card__bar-fill--${getMetricColor(parseFloat(liveLatestMetrics.cpu.value))}`"
              :style="{
                width: `${Math.min(parseFloat(liveLatestMetrics.cpu.value), 100)}%`,
              }"
            ></div>
          </div>
        </div>
      </div>
      <div class="metric-card__chart">
        <Line :data="cpuChartData" :options="deviceChartOptions" />
      </div>
    </div>

    <!-- ─── Memory chart ──────────────────────────────── -->
    <div class="metric-card mb-4">
      <div class="metric-card__header">
        <div class="metric-card__icon metric-card__icon--memory">
          <v-icon size="14">mdi-memory</v-icon>
        </div>
        <div>
          <div class="metric-card__label">Memory Usage</div>
          <div
            class="metric-card__value"
            :class="`metric-card__value--${getMetricColor(parseFloat(liveLatestMetrics.memory?.value))}`"
          >
            {{ formatValue("memory", liveLatestMetrics.memory?.value) }}
          </div>
        </div>
        <div class="metric-card__bar-wrap" v-if="liveLatestMetrics.memory">
          <div class="metric-card__bar">
            <div
              class="metric-card__bar-fill"
              :class="`metric-card__bar-fill--${getMetricColor(parseFloat(liveLatestMetrics.memory.value))}`"
              :style="{
                width: `${Math.min(parseFloat(liveLatestMetrics.memory.value), 100)}%`,
              }"
            ></div>
          </div>
        </div>
      </div>
      <div class="metric-card__chart">
        <Line :data="memoryChartData" :options="deviceChartOptions" />
      </div>
    </div>

    <!-- ─── Active Connections chart ──────────────────────── -->
    <div
      class="metric-card mb-4"
      v-if="
        liveLatestMetrics.active_users !== null &&
        liveLatestMetrics.active_users !== undefined
      "
    >
      <div class="metric-card__header">
        <div
          class="metric-card__icon"
          style="background: rgba(245, 158, 11, 0.12); color: #f59e0b"
        >
          <v-icon size="14">mdi-account-multiple</v-icon>
        </div>
        <div>
          <div class="metric-card__label">Active Connections</div>
          <div
            class="metric-card__value"
            :class="`metric-card__value--${getMetricColor(Math.min((parseFloat(liveLatestMetrics.active_users?.value) / 100) * 100, 100))}`"
          >
            {{ liveLatestMetrics.active_users?.value || 0 }}
            <span
              class="text-caption font-weight-medium ml-1"
              style="color: rgba(var(--v-theme-on-surface), 0.35)"
              >connections</span
            >
          </div>
        </div>
        <div class="metric-card__bar-wrap">
          <div class="metric-card__bar">
            <div
              class="metric-card__bar-fill"
              :class="`metric-card__bar-fill--${getMetricColor(Math.min((parseFloat(liveLatestMetrics.active_users.value) / 100) * 100, 100))}`"
              :style="{
                width: `${Math.min((parseFloat(liveLatestMetrics.active_users.value) / 100) * 100, 100)}%`,
              }"
            ></div>
          </div>
        </div>
      </div>

      <!-- Service Detail breakdown -->
      <div class="service-detail">
        <div class="service-item">
          <v-icon size="12" class="mr-1" color="success"
            >mdi-shield-lock</v-icon
          >
          <span class="service-label">HTTPS:</span>
          <span class="service-val">{{
            liveLatestMetrics.https_users?.value || 0
          }}</span>
        </div>
        <div class="service-item ml-4">
          <v-icon size="12" class="mr-1" color="warning"
            >mdi-shield-outline</v-icon
          >
          <span class="service-label">HTTP:</span>
          <span class="service-val">{{
            liveLatestMetrics.http_users?.value || 0
          }}</span>
        </div>
        <div class="ml-auto opacity-30 text-caption font-weight-bold">
          PORT 443/80
        </div>
      </div>

      <div class="metric-card__chart">
        <Line :data="activeUsersChartData" :options="activeUsersChartOptions" />
      </div>
    </div>

    <!-- ─── Disk partitions ───────────────────────────── -->
    <div class="metric-card mb-4">
      <div class="metric-card__section-title">
        <v-icon size="14" class="mr-1">mdi-harddisk</v-icon>
        Disk Partitions
      </div>
      <div
        v-if="Object.keys(liveLatestMetrics.disk).length > 0"
        class="disk-grid"
      >
        <div
          v-for="(diskData, diskName) in liveLatestMetrics.disk"
          :key="diskName"
          class="disk-partition"
        >
          <div class="disk-partition__top">
            <span class="disk-partition__name">
              <v-icon size="12" class="mr-1">mdi-harddisk</v-icon>
              {{ diskName }}
            </span>
            <span
              class="disk-partition__pct"
              :class="`disk-partition__pct--${getMetricColor(parseFloat(diskData.value))}`"
            >
              {{ formatValue("disk", diskData.value) }}
            </span>
          </div>
          <div class="disk-partition__bar">
            <div
              class="disk-partition__fill"
              :class="`disk-partition__fill--${getMetricColor(parseFloat(diskData.value))}`"
              :style="{
                width: `${Math.min(parseFloat(diskData.value), 100)}%`,
              }"
            ></div>
          </div>
          <div
            class="disk-partition__space"
            v-if="formatDiskSpace(diskData.metadata)"
          >
            {{ formatDiskSpace(diskData.metadata) }}
          </div>
        </div>
      </div>
      <div v-else class="metric-card__empty">
        <v-icon size="20" class="mb-2">mdi-harddisk-remove</v-icon>
        No disk data available
      </div>
    </div>

    <!-- ─── Custom metrics ────────────────────────────── -->
    <div
      v-if="Object.keys(liveLatestMetrics.custom).length > 0"
      class="metric-card mb-4"
    >
      <div class="metric-card__section-title">
        <v-icon size="14" class="mr-1">mdi-tune-variant</v-icon>
        Custom Metrics
      </div>
      <div class="custom-grid">
        <div
          v-for="(customData, identifier) in liveLatestMetrics.custom"
          :key="identifier"
          class="custom-tile"
        >
          <div class="custom-tile__label">{{ identifier }}</div>
          <div class="custom-tile__value">
            {{ customData.value }}
            <span class="custom-tile__unit">{{ customData.unit }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- ─── Recent incidents ──────────────────────────── -->
    <div class="metric-card">
      <div class="metric-card__section-title">
        <v-icon size="14" class="mr-1">mdi-alert-circle-outline</v-icon>
        Recent Incidents
      </div>
      <div v-if="liveIncidents.length > 0" class="incidents-list">
        <div
          v-for="inc in liveIncidents.slice(0, 5)"
          :key="inc.id"
          class="inc-row"
        >
          <span class="inc-row__icon" :class="`inc-row__icon--${inc.severity}`">
            <v-icon size="11">{{ getSeverityIcon(inc.severity) }}</v-icon>
          </span>
          <div class="inc-row__body">
            <div class="inc-row__msg">{{ inc.message }}</div>
            <div class="inc-row__time">
              {{ formatRelativeTime(inc.triggered_at) }}
            </div>
          </div>
          <span class="inc-row__badge" :class="`inc-row__badge--${inc.status}`">
            {{ inc.status }}
          </span>
        </div>
      </div>
      <div v-else class="metric-card__empty">
        <v-icon size="20" class="mb-2" color="success"
          >mdi-shield-check-outline</v-icon
        >
        No active incidents
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ─── Toolbar ──────────────────────────────────────────── */
.ov-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 8px;
}
@media (max-width: 480px) {
  .ov-toolbar {
    flex-direction: column;
    align-items: flex-start;
  }
  .ov-toolbar__title {
    width: 100%;
  }
}

/* ─── Metric card wrapper ──────────────────────────────── */
.metric-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
}

.metric-card__header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

@media (max-width: 600px) {
  .metric-card__header {
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-rows: auto auto;
    padding: 12px 14px;
    gap: 8px 12px;
  }
}

@media (max-width: 600px) {
  .metric-card__header {
    padding: 12px 14px;
    gap: 10px;
  }
}

.metric-card__icon {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
@media (max-width: 600px) {
  .metric-card__icon {
    grid-row: span 1;
  }
}
.metric-card__icon--cpu {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.metric-card__icon--memory {
  background: rgba(167, 139, 250, 0.12);
  color: #a78bfa;
}

.metric-card__label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 2px;
}
.metric-card__value {
  font-size: 1.1rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.metric-card__value--success {
  color: #10b981;
}
.metric-card__value--warning {
  color: #f59e0b;
}
.metric-card__value--error {
  color: #f87171;
}

.metric-card__bar-wrap {
  flex: 1;
  min-width: 120px;
}
@media (max-width: 600px) {
  .metric-card__bar-wrap {
    grid-column: span 2;
    width: 100%;
    margin-top: 4px;
  }
}
.metric-card__bar {
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
  overflow: hidden;
}
.metric-card__bar-fill {
  height: 100%;
  border-radius: 100px;
  transition: width 0.6s ease;
}
.metric-card__bar-fill--success {
  background: #10b981;
}
.metric-card__bar-fill--warning {
  background: #f59e0b;
}
.metric-card__bar-fill--error {
  background: #f87171;
}

.service-detail {
  padding: 8px 18px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  display: flex;
  align-items: center;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 600px) {
  .service-detail {
    padding: 10px 14px;
    gap: 12px;
  }
  .service-item {
    margin-left: 0 !important;
  }
  .service-detail > .ml-auto {
    width: 100%;
    margin-left: 0 !important;
    padding-top: 4px;
    border-top: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  }
}
.service-item {
  display: flex;
  align-items: center;
}
.service-label {
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-right: 4px;
}
.service-val {
  font-size: 0.85rem;
  font-weight: 900;
  font-family: monospace;
}

.metric-card__chart {
  padding: 16px 18px;
  height: 240px;
}

@media (max-width: 768px) {
  .metric-card__chart {
    height: 180px;
    padding: 12px 10px;
  }
}

@media (max-width: 480px) {
  .metric-card__chart {
    height: 140px;
  }
}

.metric-card__section-title {
  display: flex;
  align-items: center;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.metric-card__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  text-align: center;
}

/* ─── Disk ─────────────────────────────────────────────── */
.disk-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.disk-partition {
  padding: 14px 18px;
  background: rgba(var(--v-theme-on-surface), 0.015);
}

@media (max-width: 480px) {
  .disk-grid {
    grid-template-columns: 1fr;
  }
}
.disk-partition:first-child {
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.disk-partition__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.disk-partition__name {
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-family: monospace;
  display: flex;
  align-items: center;
}
.disk-partition__pct {
  font-size: 0.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.disk-partition__pct--success {
  color: #10b981;
}
.disk-partition__pct--warning {
  color: #f59e0b;
}
.disk-partition__pct--error {
  color: #f87171;
}

.disk-partition__bar {
  height: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 100px;
  overflow: hidden;
  margin-bottom: 5px;
}
.disk-partition__fill {
  height: 100%;
  border-radius: 100px;
  transition: width 0.6s ease;
}
.disk-partition__fill--success {
  background: #10b981;
}
.disk-partition__fill--warning {
  background: #f59e0b;
}
.disk-partition__fill--error {
  background: #f87171;
}

.disk-partition__space {
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  text-align: right;
}

/* ─── Custom metrics ───────────────────────────────────── */
.custom-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 1px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
@media (max-width: 480px) {
  .custom-grid {
    grid-template-columns: 1fr 1fr;
  }
}
.custom-tile {
  padding: 14px 16px;
  background: rgba(var(--v-theme-on-surface), 0.015);
  text-align: center;
}
.custom-tile__label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-bottom: 4px;
}
.custom-tile__value {
  font-size: 1rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-variant-numeric: tabular-nums;
}
.custom-tile__unit {
  font-size: 0.65rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.35);
  margin-left: 2px;
}

/* ─── Incidents ────────────────────────────────────────── */
.incidents-list {
  padding: 8px 0;
}

.inc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.04);
  transition: background 0.12s;
}
.inc-row:last-child {
  border-bottom: none;
}
.inc-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.inc-row__icon {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.inc-row__icon--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.inc-row__icon--warning {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.inc-row__icon--info {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}

.inc-row__body {
  flex: 1;
  min-width: 0;
}
.inc-row__msg {
  font-size: 0.8rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.75);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.inc-row__time {
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  margin-top: 2px;
}

@media (max-width: 600px) {
  .inc-row {
    padding: 10px 14px;
    gap: 8px;
  }
  .inc-row__msg {
    font-size: 0.75rem;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
}

.inc-row__badge {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 7px;
  border-radius: 5px;
  flex-shrink: 0;
}
.inc-row__badge--open {
  background: rgba(248, 113, 113, 0.1);
  color: #f87171;
}
.inc-row__badge--acknowledged {
  background: rgba(251, 191, 36, 0.1);
  color: #fbbf24;
}
.inc-row__badge--resolved {
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}
</style>

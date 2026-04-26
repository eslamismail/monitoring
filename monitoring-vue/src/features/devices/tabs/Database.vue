<script setup>
import { inject, computed } from "vue";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { formatRelativeTime } from "@utils/format";

const { liveLatestMetrics, device } = inject("deviceContext");
const { getMetricColor } = useDeviceStatus();

const dbMetrics = computed(() => {
  return liveLatestMetrics.database || {};
});

const replicationMetrics = computed(() => {
  const metrics = dbMetrics.value;
  return {
    io_running: metrics.slave_io_running,
    sql_running: metrics.slave_sql_running,
    seconds_behind: metrics.seconds_behind_master,
  };
});

const generalMetrics = computed(() => {
  const metrics = dbMetrics.value;
  return [
    { label: "Uptime", value: metrics.uptime?.value, unit: "s", icon: "mdi-clock-outline" },
    { label: "Threads", value: metrics.threads?.value, unit: "", icon: "mdi-transit-connection" },
    { label: "Questions", value: metrics.questions?.value, unit: "", icon: "mdi-help-circle-outline" },
    { label: "Slow Queries", value: metrics.slow_queries?.value, unit: "", icon: "mdi-timer-slow" },
  ].filter(m => m.value !== undefined);
});

const hasDatabase = computed(() => {
  return Object.keys(dbMetrics.value).length > 0;
});

const isSlave = computed(() => {
  return replicationMetrics.value.io_running !== undefined || replicationMetrics.value.sql_running !== undefined;
});
</script>

<template>
  <div class="db-container">
    <div v-if="!hasDatabase" class="db-empty">
      <v-icon size="64" color="grey-lighten-1" class="mb-4">mdi-database-off-outline</v-icon>
      <h3 class="text-h6 mb-2">No Database Metrics</h3>
      <p class="text-body-2 text-medium-emphasis">
        We couldn't detect any database metrics for this device. 
        Make sure MySQL/MariaDB is running and accessible by the agent.
      </p>
    </div>

    <template v-else>
      <!-- Replication Status -->
      <div v-if="isSlave" class="db-section">
        <div class="db-section__title">
          <v-icon size="16" class="mr-2">mdi-sync</v-icon>
          Replication Status
        </div>

        <div class="db-grid">
          <div class="db-card">
            <div class="db-card__label">IO Thread</div>
            <div :class="['db-card__value', replicationMetrics.io_running?.value ? 'text-success' : 'text-error']">
              {{ replicationMetrics.io_running?.metadata?.text || (replicationMetrics.io_running?.value ? 'Yes' : 'No') }}
            </div>
            <v-icon :color="replicationMetrics.io_running?.value ? 'success' : 'error'" class="db-card__icon">
              {{ replicationMetrics.io_running?.value ? 'mdi-check-circle' : 'mdi-alert-circle' }}
            </v-icon>
          </div>

          <div class="db-card">
            <div class="db-card__label">SQL Thread</div>
            <div :class="['db-card__value', replicationMetrics.sql_running?.value ? 'text-success' : 'text-error']">
              {{ replicationMetrics.sql_running?.metadata?.text || (replicationMetrics.sql_running?.value ? 'Yes' : 'No') }}
            </div>
            <v-icon :color="replicationMetrics.sql_running?.value ? 'success' : 'error'" class="db-card__icon">
              {{ replicationMetrics.sql_running?.value ? 'mdi-check-circle' : 'mdi-alert-circle' }}
            </v-icon>
          </div>

          <div class="db-card">
            <div class="db-card__label">Seconds Behind Master</div>
            <div :class="['db-card__value', replicationMetrics.seconds_behind?.value > 60 ? 'text-warning' : 'text-primary']">
              {{ replicationMetrics.seconds_behind?.value ?? '0' }}s
            </div>
            <v-icon color="primary" class="db-card__icon">mdi-timer-outline</v-icon>
          </div>
        </div>
      </div>

      <!-- General Stats -->
      <div class="db-section">
        <div class="db-section__title">
          <v-icon size="16" class="mr-2">mdi-database</v-icon>
          General Statistics
        </div>

        <div class="db-grid">
          <div v-for="m in generalMetrics" :key="m.label" class="db-card">
            <div class="db-card__label">{{ m.label }}</div>
            <div class="db-card__value">{{ m.value }}{{ m.unit }}</div>
            <v-icon color="grey" class="db-card__icon">{{ m.icon }}</v-icon>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.db-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.db-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  text-align: center;
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-radius: 16px;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
}

.db-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.db-section__title {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.db-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.db-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 12px;
  padding: 16px;
  position: relative;
  overflow: hidden;
}

.db-card__label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  opacity: 0.5;
  margin-bottom: 4px;
}

.db-card__value {
  font-size: 20px;
  font-weight: 700;
}

.db-card__icon {
  position: absolute;
  right: -8px;
  bottom: -8px;
  font-size: 48px !important;
  opacity: 0.05;
}

.text-success { color: #10b981 !important; }
.text-error { color: #ef4444 !important; }
.text-warning { color: #f59e0b !important; }
.text-primary { color: #3b82f6 !important; }
</style>

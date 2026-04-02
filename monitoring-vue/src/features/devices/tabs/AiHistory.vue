<script setup>
import { inject } from "vue";
import moment from "moment";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import PredictionHistoryChart from "../partials/PredictionHistoryChart.vue";
import PredictionQualityPieChart from "../partials/PredictionQualityPieChart.vue";
import PredictionTraceChart from "../partials/PredictionTraceChart.vue";
import PredictionUserImpactChart from "../partials/PredictionUserImpactChart.vue";

const { predictionHistory } = inject("deviceContext");
const { getStatusColor } = useDeviceStatus();

const anomalyPct = (score) => (Number(score) * 100).toFixed(1);
const isAnomaly = (score) => Number(score) > 0.5;
</script>

<template>
  <div>
    <!-- Section label -->
    <div class="aih-label">
      <v-icon size="14" class="mr-1">mdi-robot-outline</v-icon>
      AI Prediction Analysis
    </div>

    <!-- Chart cards -->
    <div class="aih-chart-card mb-4">
      <div class="aih-chart-card__header">
        <span class="aih-chart-card__title">Prediction History</span>
        <span class="aih-badge aih-badge--info">Life vs Anomaly</span>
      </div>
      <div class="aih-chart-card__body">
        <PredictionHistoryChart :history="predictionHistory" />
      </div>
    </div>

    <div class="aih-row">
      <div class="aih-chart-card aih-chart-card--half">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title">Prediction Quality</span>
        </div>
        <div class="aih-chart-card__body">
          <PredictionQualityPieChart :history="predictionHistory" />
        </div>
      </div>
      <div class="aih-chart-card aih-chart-card--half">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title"
            >Trace (Reconstruction Error)</span
          >
        </div>
        <div class="aih-chart-card__body">
          <PredictionTraceChart :history="predictionHistory" />
        </div>
      </div>
    </div>

    <div class="aih-chart-card mb-4">
      <div class="aih-chart-card__header">
        <span class="aih-chart-card__title">User Impact</span>
      </div>
      <div class="aih-chart-card__body">
        <PredictionUserImpactChart :history="predictionHistory" />
      </div>
    </div>

    <!-- Data table -->
    <div class="aih-table-card">
      <div class="aih-table-card__header">
        <v-icon size="14" class="mr-1">mdi-table</v-icon>
        Historical Data Points
        <span class="aih-badge aih-badge--primary ml-2">{{
          predictionHistory.length
        }}</span>
      </div>

      <div v-if="predictionHistory.length === 0" class="aih-empty">
        <v-icon size="24" class="mb-2">mdi-brain</v-icon>
        No prediction data yet — train the model to generate history
      </div>

      <v-data-table
        v-else
        :headers="[
          { title: 'Time', key: 'created_at', sortable: false },
          { title: 'Predicted Life', key: 'predicted_hours', sortable: false },
          { title: 'Anomaly Score', key: 'anomaly_score', sortable: false },
          { title: 'Confidence', key: 'confidence_score', sortable: false },
          { title: 'Status', key: 'status', sortable: false },
        ]"
        :items="predictionHistory"
        :items-per-page="10"
        hover
        class="aih-table"
        density="compact"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row@5" />
        </template>
        <template #bottom></template>

        <template v-slot:item.created_at="{ item }">
          <span class="aih-cell-time">{{
            moment(item.created_at).format("YYYY-MM-DD HH:mm")
          }}</span>
        </template>

        <template v-slot:item.predicted_hours="{ item }">
          <span
            v-if="
              item.predicted_hours !== null &&
              item.predicted_hours !== undefined
            "
            class="aih-cell-life"
          >
            {{ Number(item.predicted_hours).toFixed(1) }}h
            <span class="aih-cell-life__days"
              >({{ (Number(item.predicted_hours) / 24).toFixed(1) }}d)</span
            >
          </span>
          <span v-else class="aih-cell-muted">—</span>
        </template>

        <template v-slot:item.anomaly_score="{ item }">
          <span
            class="aih-score-badge"
            :class="
              isAnomaly(item.anomaly_score)
                ? 'aih-score-badge--anomaly'
                : 'aih-score-badge--normal'
            "
          >
            <v-icon size="10" class="mr-1">{{
              isAnomaly(item.anomaly_score) ? "mdi-alert" : "mdi-check"
            }}</v-icon>
            {{ anomalyPct(item.anomaly_score) }}%
          </span>
        </template>

        <template v-slot:item.confidence_score="{ item }">
          <span class="aih-cell-conf">
            {{
              item.confidence_score
                ? Number(item.confidence_score).toFixed(1)
                : "0.0"
            }}%
          </span>
        </template>

        <template v-slot:item.status="{ item }">
          <span
            class="aih-status-badge"
            :class="`aih-status-badge--${item.status}`"
          >
            {{ item.status }}
          </span>
        </template>
      </v-data-table>
    </div>
  </div>
</template>

<style scoped>
/* ─── Label ─────────────────────────────────────────────── */
.aih-label {
  display: flex;
  align-items: center;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 16px;
}

/* ─── Chart card ─────────────────────────────────────────── */
.aih-chart-card {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
  margin-bottom: 12px;
}
.aih-chart-card--half {
  flex: 1;
  min-width: 0;
}

.aih-row {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
}
@media (max-width: 640px) {
  .aih-row {
    flex-direction: column;
  }
}

.aih-chart-card__header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.aih-chart-card__title {
  font-size: 0.82rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.75);
}
.aih-chart-card__body {
  padding: 16px 18px;
}

/* ─── Badges ─────────────────────────────────────────────── */
.aih-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 6px;
}
.aih-badge--info {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.aih-badge--primary {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

/* ─── Data table card ────────────────────────────────────── */
.aih-table-card {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  overflow: hidden;
}
.aih-table-card__header {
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
.aih-table {
  background: transparent !important;
}

.aih-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.3);
  text-align: center;
}

/* ─── Table cells ────────────────────────────────────────── */
.aih-cell-time {
  font-size: 0.78rem;
  font-family: monospace;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.aih-cell-life {
  font-size: 0.82rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-variant-numeric: tabular-nums;
}
.aih-cell-life__days {
  font-size: 0.72rem;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-left: 4px;
}
.aih-cell-conf {
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.aih-cell-muted {
  color: rgba(var(--v-theme-on-surface), 0.25);
}

.aih-score-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
}
.aih-score-badge--anomaly {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
.aih-score-badge--normal {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}

.aih-status-badge {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 6px;
}
.aih-status-badge--online {
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
}
.aih-status-badge--offline {
  background: rgba(107, 114, 128, 0.12);
  color: #9ca3af;
}
.aih-status-badge--warning {
  background: rgba(245, 158, 11, 0.12);
  color: #f59e0b;
}
.aih-status-badge--critical {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
</style>

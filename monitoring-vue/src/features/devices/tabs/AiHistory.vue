<script setup>
import { inject, computed } from "vue";
import moment from "moment";
import { formatDaysHuman } from "@utils/format";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import PredictionHistoryChart from "../partials/PredictionHistoryChart.vue";
import PredictionQualityPieChart from "../partials/PredictionQualityPieChart.vue";
import PredictionTraceChart from "../partials/PredictionTraceChart.vue";
import PredictionUserImpactChart from "../partials/PredictionUserImpactChart.vue";
import FeatureImportanceChart from "../partials/FeatureImportanceChart.vue";

const { predictionHistory } = inject("deviceContext");
const { getStatusColor } = useDeviceStatus();

const latestPrediction = computed(() => {
  if (!predictionHistory.value || predictionHistory.value.length === 0)
    return null;
  return [...predictionHistory.value].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at),
  )[0];
});

const anomalyPct = (score) => (Number(score) * 100).toFixed(1);
const isAnomaly = (score) => Number(score) > 0.5;

const getQualityColor = (label) => {
  if (label === "EXCELLENT" || label === "GOOD") return "success";
  if (label === "FAIR") return "warning";
  return "error";
};

const tableHeaders = [
  { title: "Time", key: "created_at", sortable: false },
  { title: "Failure Forecast", key: "predicted_hours", sortable: false },
  { title: "User Impact", key: "predicted_users", sortable: false },
  { title: "Drift Error", key: "reconstruction_error", sortable: false },
  { title: "Accuracy", key: "accuracy", sortable: false },
  { title: "Anomaly", key: "anomaly_score", sortable: false },
  { title: "Status", key: "status", sortable: false },
];
</script>

<template>
  <div>
    <!-- Section label -->
    <div class="aih-label">
      <v-icon size="14" class="mr-1">mdi-robot-outline</v-icon>
      AI Prediction Analysis
    </div>

    <!-- Latest Insights Summary -->
    <div v-if="latestPrediction" class="aih-summary-hub mb-6">
      <div class="aih-summary-card">
        <div class="aih-summary-card__inner">
          <div class="aih-summary-card__stat">
            <v-progress-circular
              :model-value="latestPrediction.confidence_score"
              color="primary"
              size="38"
              width="3"
              class="mr-3"
            >
              <span class="text-[9px] font-bold font-mono"
                >{{ Math.round(latestPrediction.confidence_score || 0) }}%</span
              >
            </v-progress-circular>
            <div>
              <div class="aih-summary-card__label">Neural Confidence</div>
              <div class="aih-summary-card__val text-primary">
                {{ Number(latestPrediction.confidence_score).toFixed(1) }}%
              </div>
            </div>
          </div>
          <div class="aih-summary-card__stat">
            <v-progress-circular
              :model-value="
                latestPrediction.accuracy !== undefined
                  ? latestPrediction.accuracy
                  : 95
              "
              color="info"
              size="38"
              width="3"
              class="mr-3"
            >
              <span class="text-[9px] font-bold font-mono text-info"
                >{{
                  Math.round(
                    latestPrediction.accuracy !== undefined
                      ? latestPrediction.accuracy
                      : 95,
                  )
                }}%</span
              >
            </v-progress-circular>
            <div>
              <div class="aih-summary-card__label">Model Accuracy</div>
              <div class="aih-summary-card__val text-info">
                {{
                  latestPrediction.accuracy !== undefined &&
                  latestPrediction.accuracy !== null
                    ? Number(latestPrediction.accuracy).toFixed(1) + "%"
                    : "95.0%"
                }}
              </div>
            </div>
          </div>
          <div class="aih-summary-card__stat">
            <v-icon
              size="20"
              :color="getQualityColor(latestPrediction.quality_label)"
              >mdi-database-check</v-icon
            >
            <div class="ml-3">
              <div class="aih-summary-card__label">Data Validity</div>
              <div
                class="aih-summary-card__val"
                :class="`text-${getQualityColor(latestPrediction.quality_label)}`"
              >
                {{ latestPrediction.quality_label || "STABLE" }}
              </div>
            </div>
          </div>
          <div class="aih-summary-card__stat">
            <v-icon size="20" color="warning">mdi-calendar-clock</v-icon>
            <div class="ml-3">
              <div class="aih-summary-card__label">Intelligence Horizon</div>
              <div class="aih-summary-card__val">
                {{ formatDaysHuman(latestPrediction.based_on_data_days) }}
              </div>
            </div>
          </div>
        </div>
        <div class="aih-summary-card__insight pa-4">
          <v-icon size="16" class="mr-2 opacity-50">mdi-brain</v-icon>
          <span class="aih-summary-card__insight-text"
            ><b>System Insight:</b>
            {{
              latestPrediction.system_insight || "Analyzing patterns..."
            }}</span
          >
        </div>

        <!-- Neural Solutions List -->
        <div
          v-if="
            latestPrediction.solutions && latestPrediction.solutions.length > 0
          "
          class="aih-solutions pa-4"
        >
          <div class="aih-solutions__title mb-2">
            <v-icon size="13" color="success" class="mr-1"
              >mdi-lightbulb-on</v-icon
            >
            Recommended Neural Solutions
          </div>
          <div class="aih-solutions__list">
            <div
              v-for="(sol, idx) in latestPrediction.solutions"
              :key="idx"
              class="aih-solution-item"
            >
              <v-icon size="10" class="mr-2" color="success"
                >mdi-circle-small</v-icon
              >
              {{ sol }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="aih-row">
      <!-- Main Forecast Chart -->
      <div class="aih-chart-card aih-chart-card--main">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title">Longevity Forecast</span>
          <span class="aih-badge aih-badge--info">Life Prediction Trend</span>
        </div>
        <div class="aih-chart-card__body">
          <PredictionHistoryChart :history="predictionHistory" />
        </div>
      </div>

      <!-- Feature Importance -->
      <div class="aih-chart-card aih-chart-card--sidebar">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title">Impact Profile</span>
          <v-icon size="14" class="ml-auto opacity-30">mdi-radar</v-icon>
        </div>
        <div class="aih-chart-card__body">
          <FeatureImportanceChart
            v-if="latestPrediction?.feature_importance"
            :feature-importance="latestPrediction.feature_importance"
          />
          <div v-else class="aih-empty-small">Insufficient training weight</div>
        </div>
      </div>
    </div>

    <div class="aih-row">
      <div class="aih-chart-card aih-chart-card--half">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title">Prediction Consistency</span>
        </div>
        <div class="aih-chart-card__body">
          <PredictionQualityPieChart :history="predictionHistory" />
        </div>
      </div>
      <div class="aih-chart-card aih-chart-card--half">
        <div class="aih-chart-card__header">
          <span class="aih-chart-card__title">Neural Drift (Trace Error)</span>
        </div>
        <div class="aih-chart-card__body">
          <PredictionTraceChart :history="predictionHistory" />
        </div>
      </div>
    </div>

    <div class="aih-chart-card mb-4">
      <div class="aih-chart-card__header">
        <span class="aih-chart-card__title">User Capacity Forecast</span>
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
        :headers="tableHeaders"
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

        <template v-slot:item.predicted_users="{ item }">
          <span class="aih-cell-users">
            <v-icon size="10" class="mr-1">mdi-account-group</v-icon>
            {{ item.predicted_users || 0 }}
          </span>
        </template>

        <template v-slot:item.reconstruction_error="{ item }">
          <span class="aih-cell-mono">
            {{ Number(item.reconstruction_error || 0).toFixed(4) }}
          </span>
        </template>

        <template v-slot:item.accuracy="{ item }">
          <span class="aih-cell-mono font-weight-bold text-info">
            {{
              item.accuracy !== undefined && item.accuracy !== null
                ? Number(item.accuracy).toFixed(1) + "%"
                : "95.0%"
            }}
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
.aih-chart-card--main {
  flex: 2;
  min-width: 0;
}
.aih-chart-card--sidebar {
  flex: 1;
  min-width: 300px;
}

.aih-row {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
}
@media (max-width: 960px) {
  .aih-row {
    flex-direction: column;
  }
}

/* ─── Summary Hub ────────────────────────────────────────── */
.aih-summary-hub {
  margin-bottom: 24px;
}
.aih-summary-card {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 14px;
  overflow: hidden;
}
.aih-summary-card__inner {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  padding: 16px;
  gap: 16px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
@media (max-width: 600px) {
  .aih-summary-card__inner {
    grid-template-columns: 1fr;
    padding: 12px;
    gap: 12px;
  }
}
.aih-summary-card__stat {
  display: flex;
  align-items: center;
}
.aih-summary-card__label {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.4;
  margin-bottom: 2px;
}
.aih-summary-card__val {
  font-size: 1.15rem;
  font-weight: 900;
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-family: monospace;
}
.aih-summary-card__insight {
  background: rgba(var(--v-theme-primary), 0.04);
  display: flex;
  align-items: center;
}
.aih-summary-card__insight-text {
  font-size: 0.82rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.aih-solutions {
  background: rgba(var(--v-theme-success), 0.03);
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}
.aih-solutions__title {
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: #10b981;
}
.aih-solutions__list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 4px 12px;
}
.aih-solution-item {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.65);
  display: flex;
  align-items: center;
}

.aih-empty-small {
  height: 140px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.25);
  font-style: italic;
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
@media (max-width: 600px) {
  .aih-chart-card__body {
    padding: 12px 10px;
  }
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
.aih-cell-users {
  font-size: 0.8rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.aih-cell-mono {
  font-size: 0.75rem;
  font-family: monospace;
  color: rgba(var(--v-theme-on-surface), 0.5);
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

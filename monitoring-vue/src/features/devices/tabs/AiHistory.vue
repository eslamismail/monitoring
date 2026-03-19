<script setup>
import { computed, inject } from "vue";
import moment from "moment";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import PredictionHistoryChart from "../partials/PredictionHistoryChart.vue";
import PredictionQualityPieChart from "../partials/PredictionQualityPieChart.vue";
import PredictionTraceChart from "../partials/PredictionTraceChart.vue";
import PredictionUserImpactChart from "../partials/PredictionUserImpactChart.vue";

const { predictionHistory } = inject("deviceContext");

const { getStatusColor } = useDeviceStatus();
</script>

<template>
  <div>
    <v-row>
      <v-col cols="12">
        <v-card class="pa-4 border" variant="flat">
          <div class="d-flex align-center justify-space-between mb-4">
            <h2 class="text-h6 font-weight-bold">Prediction History</h2>
            <v-chip color="info" variant="tonal" size="small">
              Life vs Anomaly
            </v-chip>
          </div>
          <PredictionHistoryChart :history="predictionHistory" />
        </v-card>
      </v-col>

      <v-col cols="12">
        <v-card class="pa-4 border h-100" variant="flat">
          <h2 class="text-h6 font-weight-bold mb-4">Prediction Quality</h2>
          <PredictionQualityPieChart :history="predictionHistory" />
        </v-card>
      </v-col>

      <v-col cols="12">
        <v-card class="pa-4 border h-100" variant="flat">
          <h2 class="text-h6 font-weight-bold mb-4">
            Trace (Reconstruction Error)
          </h2>
          <PredictionTraceChart :history="predictionHistory" />
        </v-card>
      </v-col>

      <v-col cols="12">
        <v-card class="pa-4 border h-100" variant="flat">
          <h2 class="text-h6 font-weight-bold mb-4">User Impact</h2>
          <PredictionUserImpactChart :history="predictionHistory" />
        </v-card>
      </v-col>
    </v-row>

    <v-card class="mt-6 border" variant="flat">
      <v-card-title class="pa-4 text-h6 font-weight-bold"
        >Historical Data Points</v-card-title
      >
      <v-data-table
        :headers="[
          { title: 'Time', key: 'created_at' },
          { title: 'Predicted Life', key: 'predicted_hours' },
          { title: 'Anomaly Score', key: 'anomaly_score' },
          { title: 'Confidence', key: 'confidence_score' },
          { title: 'Status', key: 'status' },
        ]"
        :items="predictionHistory"
        :items-per-page="10"
        class="text-body-2"
      >
        <template v-slot:item.created_at="{ item }">
          {{ moment(item.created_at).format("YYYY-MM-DD HH:mm") }}
        </template>
        <template v-slot:item.predicted_hours="{ item }">
          <template
            v-if="
              item.predicted_hours !== null &&
              item.predicted_hours !== undefined
            "
          >
            {{ Number(item.predicted_hours).toFixed(1) }}h ({{
              (Number(item.predicted_hours) / 24).toFixed(1)
            }}d)
          </template>
          <template v-else>—</template>
        </template>
        <template v-slot:item.anomaly_score="{ item }">
          <v-chip
            :color="Number(item.anomaly_score) > 0.5 ? 'error' : 'success'"
            size="x-small"
            variant="flat"
          >
            {{ (Number(item.anomaly_score) * 100).toFixed(1) }}%
          </v-chip>
        </template>
        <template v-slot:item.confidence_score="{ item }">
          {{
            item.confidence_score
              ? Number(item.confidence_score).toFixed(1)
              : "0.0"
          }}%
        </template>
        <template v-slot:item.status="{ item }">
          <v-chip
            :color="getStatusColor(item.status)"
            size="x-small"
            variant="flat"
            class="text-uppercase"
          >
            {{ item.status }}
          </v-chip>
        </template>
      </v-data-table>
    </v-card>
  </div>
</template>

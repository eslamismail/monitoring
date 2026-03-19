<script setup>
import { inject } from "vue";
import { Line } from "vue-chartjs";
import { useDeviceStatus } from "@composables/useDeviceStatus";
import { formatValue, formatDiskSpace } from "@utils/format";
import moment from "moment";

const {
  liveLatestMetrics,
  cpuChartData,
  memoryChartData,
  deviceChartOptions,
  liveIncidents,
  isPolling,
  pollNow,
} = inject("deviceContext");

const emit = defineEmits(["pollNow"]);

const { getMetricColor, getSeverityColor } = useDeviceStatus();

const formatRelativeTime = (time) => {
  return moment(time).fromNow();
};
</script>

<template>
  <div>
    <div class="d-flex align-center justify-space-between mb-4">
      <h2 class="text-h6 font-weight-bold">Metrics</h2>
      <v-btn
        variant="tonal"
        size="small"
        @click="pollNow"
        :loading="isPolling"
        >Poll Now</v-btn
      >
    </div>
    <v-row>
      <v-col cols="12" md="12">
        <v-card class="pa-4 border" variant="flat">
          <div class="text-subtitle-2 mb-1">CPU Load</div>
          <div class="text-h6 mb-4">
            {{ formatValue("cpu", liveLatestMetrics.cpu?.value) }}
          </div>
          <div style="height: 250px">
            <Line :data="cpuChartData" :options="deviceChartOptions" />
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" md="12">
        <v-card class="pa-4 border" variant="flat">
          <div class="text-subtitle-2 mb-1">Memory Usage</div>
          <div class="text-h6 mb-4">
            {{ formatValue("memory", liveLatestMetrics.memory?.value) }}
          </div>
          <div style="height: 250px">
            <Line :data="memoryChartData" :options="deviceChartOptions" />
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-row class="mt-4" v-if="Object.keys(liveLatestMetrics.custom).length > 0">
      <v-col cols="12">
        <v-card class="pa-4 border" variant="flat">
          <div class="text-subtitle-2 mb-4">Custom Metrics</div>
          <v-row>
            <v-col
              v-for="(customData, identifier) in liveLatestMetrics.custom"
              :key="identifier"
              cols="12"
              md="4"
              lg="3"
            >
              <v-card variant="outlined" class="pa-3 text-center">
                <div class="text-caption text-medium-emphasis mb-1">
                  {{ identifier }}
                </div>
                <div class="text-h6 font-weight-bold">
                  {{ customData.value }}
                  <span class="text-caption font-weight-medium">{{
                    customData.unit
                  }}</span>
                </div>
              </v-card>
            </v-col>
          </v-row>
        </v-card>
      </v-col>
    </v-row>

    <v-row class="mt-4">
      <v-col cols="12">
        <v-card class="pa-4 border" variant="flat">
          <div class="text-subtitle-2 mb-4">Disk Partitions</div>
          <v-row v-if="Object.keys(liveLatestMetrics.disk).length > 0">
            <v-col
              v-for="(diskData, diskName) in liveLatestMetrics.disk"
              :key="diskName"
              cols="12"
              md="6"
              lg="4"
            >
              <div class="d-flex justify-space-between align-center mb-1">
                <span
                  class="text-body-2 font-weight-medium text-truncate mr-2"
                  :title="diskName"
                >
                  <v-icon size="small" class="mr-1">mdi-harddisk</v-icon>
                  {{ diskName }}
                </span>
                <span class="text-body-2 font-weight-bold">{{
                  formatValue("disk", diskData.value)
                }}</span>
              </div>
              <v-progress-linear
                :model-value="diskData.value"
                :color="getMetricColor(diskData.value)"
                height="8"
                rounded
              ></v-progress-linear>
              <div
                class="text-caption text-medium-emphasis mt-1 text-right"
                v-if="formatDiskSpace(diskData.metadata)"
              >
                {{ formatDiskSpace(diskData.metadata) }}
              </div>
            </v-col>
          </v-row>
          <div v-else class="text-body-2 text-medium-emphasis text-center pa-4">
            No disk data available
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-card class="mt-6">
      <v-card-title class="pa-4 pb-0 text-body-1 font-weight-bold">
        Recent Incidents
      </v-card-title>
      <v-list v-if="liveIncidents.length > 0">
        <v-list-item v-for="inc in liveIncidents.slice(0, 5)" :key="inc.id">
          <template v-slot:prepend>
            <v-avatar
              :color="getSeverityColor(inc.severity)"
              variant="tonal"
              size="32"
            >
              <v-icon size="16">mdi-alert</v-icon>
            </v-avatar>
          </template>
          <v-list-item-title class="text-body-2">
            {{ inc.message }}
          </v-list-item-title>
          <v-list-item-subtitle class="text-caption">
            {{ formatRelativeTime(inc.triggered_at) }}
          </v-list-item-subtitle>
        </v-list-item>
      </v-list>
      <div v-else class="pa-8 text-center text-medium-emphasis">
        No active incidents
      </div>
    </v-card>
  </div>
</template>

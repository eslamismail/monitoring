<script setup>
import { inject } from "vue";
import { formatDiskSpace } from "@utils/format";

const { metricsLog } = inject("deviceContext");
</script>

<template>
  <v-card class="border" variant="flat">
    <v-card-title class="pa-4 text-h6 font-weight-bold"
      >Live Metrics Stream</v-card-title
    >
    <v-data-table
      :headers="[
        { title: 'CPU Utilization', key: 'cpu', sortable: false },
        { title: 'Memory Usage', key: 'memory', sortable: false },
        { title: 'Time', key: 'time', sortable: false },
        { title: 'Disk Usage', key: 'disk', sortable: false },
      ]"
      :items="metricsLog"
      :items-per-page="50"
      density="compact"
      class="text-body-2"
    >
      <template v-slot:item.cpu="{ item }">
        <span :class="item.cpu > 90 ? 'text-error font-weight-bold' : ''">
          {{
            item.cpu !== null ? parseFloat(item.cpu).toFixed(1) + "%" : "—"
          }}
        </span>
      </template>
      <template v-slot:item.memory="{ item }">
        <span :class="item.memory > 90 ? 'text-error font-weight-bold' : ''">
          {{
            item.memory !== null ? parseFloat(item.memory).toFixed(1) + "%" : "—"
          }}
        </span>
      </template>
      <template v-slot:item.disk="{ item }">
        <div v-if="Object.keys(item.disk || {}).length > 0">
          <div
            v-for="(diskObj, key) in item.disk"
            :key="key"
            :class="diskObj.value > 90 ? 'text-error font-weight-bold' : ''"
            class="mb-1"
          >
            <span class="font-weight-medium mr-1">{{ key }}:</span>
            <span>{{ parseFloat(diskObj.value).toFixed(1) }}%</span>
            <span
              v-if="formatDiskSpace(diskObj.metadata)"
              class="text-caption text-medium-emphasis ml-1"
            >
              ({{ formatDiskSpace(diskObj.metadata) }})
            </span>
          </div>
        </div>
        <span v-else>—</span>
      </template>
    </v-data-table>
  </v-card>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import axios from "@utils/axios";
import socket from "@utils/socket";
import { formatPreciseDateTime } from "@utils/format";
import ConfirmDialog from "@base/ConfirmDialog.vue";
import type { UnifiedResponse } from "@types";

interface LogEntry {
  id: number;
  time: number;
  level: string;
  message: string;
  context: Record<string, any>;
}

const loading = ref(false);
const logs = ref<LogEntry[]>([]);
const search = ref("");
const selectedLevel = ref<string | null>(null);
const clearing = ref(false);
const confirmClear = ref({ show: false, loading: false });

const options = ref({
  page: 1,
  itemsPerPage: 10,
});
//
const totalItems = ref(0);

const headers = [
  { title: "Time", key: "time", width: "200px", sortable: false },
  { title: "Level", key: "level", width: "120px", sortable: false },
  { title: "Message", key: "message", sortable: false },
  { title: "Context", key: "context", sortable: false, width: "300px" },
];

const fetchLogs = async () => {
  try {
    loading.value = true;
    const response = (await axios.get("/logs", {
      params: {
        page: options.value.page,
        limit: options.value.itemsPerPage,
        search: search.value,
        status: selectedLevel.value,
      },
    })) as UnifiedResponse<LogEntry[]>;
    logs.value = response.data || [];
    totalItems.value = response.meta?.total || 0;
  } catch (err) {
  } finally {
    loading.value = false;
  }
};

const handleFilterChange = () => {
  options.value.page = 1;
  fetchLogs();
};

const clearLogs = () => {
  confirmClear.value.show = true;
};

const executeClearLogs = async () => {
  try {
    confirmClear.value.loading = true;
    clearing.value = true;
    await axios.delete("/logs");
    logs.value = [];
    totalItems.value = 0;
    confirmClear.value.show = false;
  } catch (err) {
  } finally {
    clearing.value = false;
    confirmClear.value.loading = false;
  }
};

const getLevelColor = (level: string) => {
  switch (level.toLowerCase()) {
    case "fatal":
      return "deep-purple";
    case "error":
      return "error";
    case "warning":
    case "warn":
      return "warning";
    case "info":
      return "info";
    case "debug":
      return "secondary";
    default:
      return "grey";
  }
};

const getLevelIcon = (level: string) => {
  switch (level.toLowerCase()) {
    case "fatal":
      return "mdi-alert-decagram";
    case "error":
      return "mdi-alert-circle";
    case "warning":
    case "warn":
      return "mdi-alert";
    case "info":
      return "mdi-information";
    case "debug":
      return "mdi-bug";
    default:
      return "mdi-file-document";
  }
};

const levels = [
  { title: "FATAL", value: "fatal" },
  { title: "ERROR", value: "error" },
  { title: "WARNING", value: "warning" },
  { title: "INFO", value: "info" },
  { title: "DEBUG", value: "debug" },
];

const handleNewLog = (log: LogEntry) => {
  // Only add if it matches current filters and we're on the first page
  if (options.value.page !== 1) return;
  if (selectedLevel.value && log.level !== selectedLevel.value) return;
  if (
    search.value &&
    !log.message.toLowerCase().includes(search.value.toLowerCase())
  )
    return;

  // Deduplicate: check if this ID already exists
  if (logs.value.some((l) => l.id === log.id)) return;

  logs.value.unshift(log);
  totalItems.value++;

  // Optional: keep array size manageable if it grows too large
  if (logs.value.length > options.value.itemsPerPage) {
    logs.value.pop();
  }
};

onMounted(() => {
  fetchLogs();
  socket.emit("join", "admin:logs");
  socket.on("log.created", handleNewLog);
});

onUnmounted(() => {
  socket.emit("leave", "admin:logs");
  socket.off("log.created", handleNewLog);
});
</script>

<template>
  <div class="log-viewer">
    <div class="d-flex justify-space-between align-center mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1">System Logs</h1>
        <p class="text-body-1 text-medium-emphasis">
          Real-time view of application execution logs, warnings, and errors.
        </p>
      </div>
      <div>
        <v-btn
          color="primary"
          variant="tonal"
          prepend-icon="mdi-refresh"
          @click="fetchLogs"
          :loading="loading"
          class="mr-3"
        >
          Refresh
        </v-btn>
        <v-btn
          color="error"
          variant="tonal"
          prepend-icon="mdi-delete-sweep"
          @click="clearLogs"
          :loading="clearing"
          :disabled="logs.length === 0"
        >
          Clear Logs
        </v-btn>
      </div>
    </div>

    <!-- Filters -->
    <v-card class="mb-6 rounded-xl border" elevation="0">
      <v-card-text class="d-flex flex-wrap gap-4 align-center">
        <v-text-field
          v-model="search"
          append-inner-icon="mdi-magnify"
          label="Search logs..."
          variant="outlined"
          density="compact"
          hide-details
          class="flex-grow-1 mr-4"
          style="max-width: 400px"
          @update:model-value="handleFilterChange"
        ></v-text-field>

        <v-select
          v-model="selectedLevel"
          :items="levels"
          label="Filter by Level"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          style="max-width: 250px"
          @update:model-value="handleFilterChange"
        >
          <template v-slot:item="{ props, item }">
            <v-list-item v-bind="props">
              <template v-slot:prepend>
                <v-icon :color="getLevelColor(item.value)">
                  {{ getLevelIcon(item.value) }}
                </v-icon>
              </template>
            </v-list-item>
          </template>
        </v-select>

        <v-spacer></v-spacer>

        <div class="text-caption text-medium-emphasis">
          Total {{ totalItems }} entrie(s)
        </div>
      </v-card-text>
    </v-card>

    <!-- Log Table -->
    <v-card class="rounded-xl border overflow-hidden" elevation="0">
      <v-data-table-server
        :headers="headers"
        :items="logs"
        :items-length="totalItems"
        v-model:page="options.page"
        v-model:items-per-page="options.itemsPerPage"
        :loading="loading"
        @update:options="fetchLogs"
        hover
        density="comfortable"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row@10"></v-skeleton-loader>
        </template>

        <!-- Time Column -->
        <template v-slot:item.time="{ item }">
          <div class="text-body-2 text-medium-emphasis text-no-wrap">
            {{ formatPreciseDateTime(item.time) }}
          </div>
        </template>

        <!-- Level Column -->
        <template v-slot:item.level="{ item }">
          <v-chip
            :color="getLevelColor(item.level)"
            size="small"
            class="text-uppercase font-weight-bold"
            variant="flat"
          >
            <v-icon start size="small">{{ getLevelIcon(item.level) }}</v-icon>
            {{ item.level }}
          </v-chip>
        </template>

        <!-- Message Column -->
        <template v-slot:item.message="{ item }">
          <div class="font-monospace text-body-2" style="word-break: break-all">
            {{ item.message || "[No Message]" }}
          </div>
        </template>

        <!-- Context Column -->
        <template v-slot:item.context="{ item }">
          <v-menu
            v-if="Object.keys(item.context).length > 3"
            :close-on-content-click="false"
            location="start"
          >
            <template v-slot:activator="{ props }">
              <v-btn
                v-bind="props"
                size="small"
                variant="outlined"
                color="primary"
                class="text-none"
              >
                View Details ({{ Object.keys(item.context).length - 3 }})
              </v-btn>
            </template>
            <v-card min-width="400" max-width="600" class="pa-0 border">
              <v-toolbar color="surface-variant" density="compact">
                <v-toolbar-title class="text-subtitle-2 font-monospace"
                  >Log Context</v-toolbar-title
                >
              </v-toolbar>
              <v-card-text class="pa-0">
                <pre
                  class="bg-grey-darken-4 text-green-lighten-2 pa-3 text-caption overflow-auto"
                  style="max-height: 400px; margin: 0"
                  >{{ JSON.stringify(item.context, null, 2) }}</pre
                >
              </v-card-text>
            </v-card>
          </v-menu>
          <div v-else class="text-caption text-medium-emphasis">-</div>
        </template>
      </v-data-table-server>
    </v-card>

    <!-- Confirm Clear Dialog -->
    <ConfirmDialog
      v-model="confirmClear.show"
      title="Clear Logs"
      message="Are you sure you want to clear all server logs? This action cannot be undone."
      confirm-text="Clear All"
      confirm-color="error"
      :loading="confirmClear.loading"
      @confirm="executeClearLogs"
    />
  </div>
</template>

<style scoped>
.font-monospace {
  font-family: "JetBrains Mono", "Fira Code", monospace;
}
.gap-4 {
  gap: 16px;
}
</style>

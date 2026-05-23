<script setup>
import { ref, onMounted, onUnmounted, inject } from "vue";
import axios from "@utils/axios";
import moment from "moment";

const { device } = inject("deviceContext");

const logs = ref([]);
const totalLogs = ref(0);
const loading = ref(false);
const search = ref("");
const autoRefresh = ref(false);
const page = ref(1);
const itemsPerPage = ref(10);
let refreshInterval = null;

const headers = [
  { title: "Time", key: "time_created", align: "start", sortable: true },
  { title: "Level", key: "level", align: "center", sortable: true },
  { title: "Message", key: "message", align: "start", sortable: true },
];

const fetchLogs = async (options) => {
  // Only read page/itemsPerPage from real table options, not from DOM events
  if (
    options &&
    options.page !== undefined &&
    options.itemsPerPage !== undefined
  ) {
    page.value = options.page;
    itemsPerPage.value = options.itemsPerPage;
  }
  loading.value = true;
  try {
    const response = await axios.get(`/devices/${device.value.id}/logs`, {
      params: {
        page: page.value,
        limit: itemsPerPage.value,
        search: search.value || undefined,
      },
    });
    const responseData = response.data.data || response.data;
    logs.value = responseData.data || responseData || [];
    totalLogs.value = responseData.meta?.total || logs.value.length;
  } catch (error) {
    console.error("Failed to fetch logs", error);
  } finally {
    loading.value = false;
  }
};

const onSearch = () => {
  page.value = 1; // Reset to first page on new search
  fetchLogs();
};

const formatTime = (time) => moment(time).format("YYYY-MM-DD HH:mm:ss");

const getLevelColor = (level) => {
  const lvl = (level || "").toLowerCase();
  if (lvl.includes("err") || lvl.includes("crit")) return "error";
  if (lvl.includes("warn")) return "warning";
  if (lvl.includes("info")) return "info";
  return "grey";
};

const getLevelIcon = (level) => {
  const lvl = (level || "").toLowerCase();
  if (lvl.includes("err") || lvl.includes("crit")) return "mdi-close-circle";
  if (lvl.includes("warn")) return "mdi-alert";
  if (lvl.includes("info")) return "mdi-information";
  return "mdi-circle-medium";
};

const toggleAutoRefresh = () => {
  autoRefresh.value = !autoRefresh.value;
  if (autoRefresh.value) {
    fetchLogs();
    refreshInterval = setInterval(fetchLogs, 10000);
  } else {
    clearInterval(refreshInterval);
  }
};

onUnmounted(() => {
  if (refreshInterval) clearInterval(refreshInterval);
});
</script>

<template>
  <div>
    <div class="logs-toolbar">
      <div class="logs-toolbar__left">
        <v-icon color="primary" size="18" class="mr-2"
          >mdi-text-box-outline</v-icon
        >
        <span class="logs-toolbar__title">System Logs</span>
        <span class="logs-toolbar__count">{{ totalLogs }}</span>
      </div>
      <div class="logs-toolbar__right">
        <v-text-field
          v-model="search"
          placeholder="Search logs... (Press Enter)"
          prepend-inner-icon="mdi-magnify"
          hide-details
          density="compact"
          variant="outlined"
          rounded="lg"
          style="max-width: 250px"
          clearable
          @keyup.enter="onSearch"
          @click:clear="
            search = '';
            onSearch();
          "
        />
        <v-btn
          :color="autoRefresh ? 'success' : undefined"
          icon
          variant="tonal"
          rounded="lg"
          size="small"
          @click="toggleAutoRefresh"
        >
          <v-icon size="16">mdi-autorenew</v-icon>
        </v-btn>
        <v-btn
          icon
          variant="tonal"
          rounded="lg"
          size="small"
          @click="fetchLogs"
          :loading="loading"
        >
          <v-icon size="16">mdi-refresh</v-icon>
        </v-btn>
      </div>
    </div>

    <div class="logs-table-wrap">
      <v-data-table-server
        v-model:items-per-page="itemsPerPage"
        v-model:page="page"
        :headers="headers"
        :items="logs"
        :items-length="totalLogs"
        :loading="loading"
        density="compact"
        hover
        class="logs-table"
        @update:options="fetchLogs"
      >
        <template v-slot:item.time_created="{ item }">
          <span class="log-time">{{ formatTime(item.time_created) }}</span>
        </template>
        <template v-slot:item.level="{ item }">
          <v-chip
            :color="getLevelColor(item.level_display_name)"
            size="x-small"
            class="text-uppercase font-weight-bold"
            label
          >
            <v-icon start size="12">{{
              getLevelIcon(item.level_display_name)
            }}</v-icon>
            {{ item.level_display_name }}
          </v-chip>
        </template>
        <template v-slot:item.message="{ item }">
          <span class="log-message">{{ item.message }}</span>
        </template>
      </v-data-table-server>
    </div>
  </div>
</template>

<style scoped>
.logs-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.logs-toolbar__left {
  display: flex;
  align-items: center;
}

.logs-toolbar__title {
  font-size: 0.95rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  margin-right: 8px;
}

.logs-toolbar__count {
  font-size: 0.72rem;
  font-weight: 800;
  background: rgba(var(--v-theme-primary), 0.15);
  color: rgb(var(--v-theme-primary));
  padding: 2px 8px;
  border-radius: 100px;
}

.logs-toolbar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  justify-content: flex-end;
}

@media (max-width: 640px) {
  .logs-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .logs-toolbar__right {
    width: 100%;
  }
}

.logs-table-wrap {
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}

.logs-table {
  background: rgba(var(--v-theme-on-surface), 0.02) !important;
}

.log-time {
  font-family: monospace;
  font-size: 0.8rem;
  white-space: nowrap;
}

.log-message {
  font-size: 0.85rem;
  word-break: break-word;
}
</style>

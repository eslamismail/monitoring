<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import axios from "@utils/axios";

const props = defineProps({ device: Object });

const processes = ref([]);
const loading = ref(false);
const search = ref("");
const autoRefresh = ref(false);
let refreshInterval = null;

const headers = computed(() => {
  const base = [
    { title: "PID", key: "pid", align: "start", sortable: true },
    { title: "Name", key: "name", align: "start", sortable: true },
    { title: "Status", key: "status", align: "start", sortable: true },
  ];

  if (processes.value.length === 0) {
    return [
      ...base,
      { title: "CPU", key: "cpu", align: "end", sortable: true },
      { title: "Memory", key: "memory", align: "end", sortable: true },
    ];
  }

  const first = processes.value[0];

  if ("cpu_percent" in first) {
    base.push({
      title: "CPU %",
      key: "cpu_percent",
      align: "end",
      sortable: true,
    });
  } else {
    base.push({
      title: "CPU Time",
      key: "cpu_time",
      align: "end",
      sortable: true,
    });
  }

  if ("memory_mb" in first) {
    base.push({
      title: "Memory",
      key: "memory_mb",
      align: "end",
      sortable: true,
    });
  } else {
    base.push({ title: "Memory", key: "memory", align: "end", sortable: true });
  }

  return base;
});

const fetchProcesses = async () => {
  loading.value = true;
  try {
    const response = await axios.get(`/devices/${props.device.id}/processes`);
    processes.value = response.data.data || response.data;
  } catch (error) {
  } finally {
    loading.value = false;
  }
};

const formatMemory = (value, unit = "KB") => {
  let kbytes = unit === "MB" ? value * 1024 : value;
  if (kbytes > 1024 * 1024) return (kbytes / (1024 * 1024)).toFixed(2) + " GB";
  if (kbytes > 1024) return (kbytes / 1024).toFixed(2) + " MB";
  return typeof kbytes === "number"
    ? kbytes.toFixed(2) + " KB"
    : kbytes + " KB";
};

const formatCpuTime = (centiSeconds) => {
  const seconds = centiSeconds / 100;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}h ${m}m ${s}s`;
};

const getStatusColor = (status) =>
  ({
    running: "success",
    runnable: "info",
    stopped: "warning",
    invalid: "error",
  })[status] || "grey";

const toggleAutoRefresh = () => {
  autoRefresh.value = !autoRefresh.value;
  if (autoRefresh.value) {
    fetchProcesses();
    refreshInterval = setInterval(fetchProcesses, 5000);
  } else {
    clearInterval(refreshInterval);
  }
};

onMounted(() => fetchProcesses());
onUnmounted(() => {
  if (refreshInterval) clearInterval(refreshInterval);
});
</script>

<template>
  <div>
    <div class="processes-toolbar">
      <div class="processes-toolbar__left">
        <v-icon color="primary" size="18" class="mr-2"
          >mdi-format-list-bulleted</v-icon
        >
        <span class="processes-toolbar__title">Processes</span>
        <span class="processes-toolbar__count">{{ processes.length }}</span>
      </div>
      <div class="processes-toolbar__right">
        <v-text-field
          v-model="search"
          placeholder="Search processes..."
          prepend-inner-icon="mdi-magnify"
          hide-details
          density="compact"
          variant="outlined"
          rounded="lg"
          style="max-width: 220px"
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
          @click="fetchProcesses"
          :loading="loading"
        >
          <v-icon size="16">mdi-refresh</v-icon>
        </v-btn>
      </div>
    </div>

    <div class="processes-table-wrap">
      <v-data-table
        :headers="headers"
        :items="processes"
        :search="search"
        :loading="loading"
        density="compact"
        hover
        class="processes-table"
      >
        <template v-slot:item.status="{ item }">
          <span
            class="process-status-chip"
            :class="`process-status-chip--${item.status}`"
          >
            {{ item.status }}
          </span>
        </template>
        <template v-slot:item.memory="{ item }">{{
          formatMemory(item.memory)
        }}</template>
        <template v-slot:item.memory_mb="{ item }">{{
          formatMemory(item.memory_mb, "MB")
        }}</template>
        <template v-slot:item.cpu_time="{ item }">{{
          formatCpuTime(item.cpu_time)
        }}</template>
        <template v-slot:item.cpu_percent="{ item }"
          >{{ item.cpu_percent }}%</template
        >
      </v-data-table>
    </div>
  </div>
</template>

<style scoped>
.processes-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.processes-toolbar__left {
  display: flex;
  align-items: center;
}

.processes-toolbar__title {
  font-size: 0.95rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
  margin-right: 8px;
}

.processes-toolbar__count {
  font-size: 0.72rem;
  font-weight: 800;
  background: rgba(var(--v-theme-primary), 0.15);
  color: rgb(var(--v-theme-primary));
  padding: 2px 8px;
  border-radius: 100px;
}

.processes-toolbar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  justify-content: flex-end;
}

@media (max-width: 640px) {
  .processes-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .processes-toolbar__right {
    width: 100%;
  }
}

.processes-table-wrap {
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}

.processes-table {
  background: rgba(var(--v-theme-on-surface), 0.02) !important;
}

.process-status-chip {
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 6px;
  letter-spacing: 0.04em;
}

.process-status-chip--running {
  background: rgba(52, 211, 153, 0.12);
  color: #34d399;
}
.process-status-chip--runnable {
  background: rgba(96, 165, 250, 0.12);
  color: #60a5fa;
}
.process-status-chip--stopped {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}
.process-status-chip--invalid {
  background: rgba(248, 113, 113, 0.12);
  color: #f87171;
}
</style>

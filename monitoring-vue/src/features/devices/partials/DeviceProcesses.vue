<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import axios from "../../../utils/axios";

const props = defineProps({
  device: Object,
});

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
    base.push({
      title: "Memory",
      key: "memory",
      align: "end",
      sortable: true,
    });
  }

  return base;
});

const fetchProcesses = async () => {
  loading.value = true;
  try {
    const response = await axios.get(`/devices/${props.device.id}/processes`);
    processes.value = response.data.data || response.data;
  } catch (error) {
    console.error("Failed to fetch processes:", error);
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

const getStatusColor = (status) => {
  const colors = {
    running: "success",
    runnable: "info",
    stopped: "warning",
    invalid: "error",
  };
  return colors[status] || "grey";
};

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
  <v-card flat>
    <v-card-title class="d-flex align-center px-0">
      <v-icon start color="primary">mdi-format-list-bulleted</v-icon>
      Processes
      <v-chip size="small" class="ml-2" color="primary" variant="flat">{{
        processes.length
      }}</v-chip>
      <v-spacer />
      <v-text-field
        v-model="search"
        label="Search..."
        prepend-inner-icon="mdi-magnify"
        hide-details
        density="compact"
        variant="outlined"
        class="mr-4"
        style="max-width: 250px"
      />
      <v-btn
        :color="autoRefresh ? 'success' : undefined"
        icon
        @click="toggleAutoRefresh"
        ><v-icon>mdi-autorenew</v-icon></v-btn
      >
      <v-btn icon @click="fetchProcesses" :loading="loading"
        ><v-icon>mdi-refresh</v-icon></v-btn
      >
    </v-card-title>

    <v-data-table
      :headers="headers"
      :items="processes"
      :search="search"
      :loading="loading"
      density="compact"
      class="border rounded"
      hover
    >
      <template v-slot:item.status="{ item }">
        <v-chip
          :color="getStatusColor(item.status)"
          size="x-small"
          label
          class="text-uppercase font-weight-bold"
          >{{ item.status }}</v-chip
        >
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
  </v-card>
</template>

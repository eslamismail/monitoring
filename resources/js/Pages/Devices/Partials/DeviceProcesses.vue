<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { useForm } from "@inertiajs/vue3";
import axios from "axios";

const props = defineProps({
    device: Object,
});

const processes = ref([]);
const loading = ref(false);
const search = ref("");
const autoRefresh = ref(false);
let refreshInterval = null;

const headers = [
    { title: "PID", key: "pid", align: "start", sortable: true },
    { title: "Name", key: "name", align: "start", sortable: true },
    { title: "Type", key: "type", align: "start", sortable: true },
    { title: "Status", key: "status", align: "start", sortable: true },
    { title: "CPU Time", key: "cpu_time", align: "end", sortable: true },
    { title: "Memory", key: "memory", align: "end", sortable: true },
];

const fetchProcesses = async () => {
    loading.value = true;
    try {
        const response = await axios.get(
            route("devices.processes", props.device.id),
        );
        processes.value = response.data.data;
    } catch (error) {
        console.error("Failed to fetch processes:", error);
    } finally {
        loading.value = false;
    }
};

const formatMemory = (kbytes) => {
    if (kbytes > 1024 * 1024)
        return (kbytes / (1024 * 1024)).toFixed(2) + " GB";
    if (kbytes > 1024) return (kbytes / 1024).toFixed(2) + " MB";
    return kbytes + " KB";
};

const formatCpuTime = (centiSeconds) => {
    const seconds = centiSeconds / 100;
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${h}h ${m}m ${s}s`;
};

const getStatusColor = (status) => {
    switch (status) {
        case "running":
            return "success";
        case "runnable":
            return "info";
        case "stopped":
            return "warning";
        case "invalid":
            return "error";
        default:
            return "grey";
    }
};

const getTypeLabel = (type) => {
    switch (type) {
        case 2:
            return "OS";
        case 3:
            return "Driver";
        case 4:
            return "App";
        default:
            return "Unknown";
    }
};

const toggleAutoRefresh = () => {
    autoRefresh.value = !autoRefresh.value;
    if (autoRefresh.value) {
        fetchProcesses(); // Fetch immediately
        refreshInterval = setInterval(fetchProcesses, 5000);
    } else {
        clearInterval(refreshInterval);
    }
};

onMounted(() => {
    fetchProcesses();
});

onUnmounted(() => {
    if (refreshInterval) clearInterval(refreshInterval);
});
</script>

<template>
    <v-card flat>
        <v-card-title class="d-flex align-center px-0">
            <v-icon start color="primary">mdi-format-list-bulleted</v-icon>
            Running Processes
            <v-chip size="small" class="ml-2" color="primary" variant="flat">
                {{ processes.length }}
            </v-chip>
            <v-spacer></v-spacer>
            <v-text-field
                v-model="search"
                prepend-inner-icon="mdi-magnify"
                label="Search processes..."
                single-line
                hide-details
                density="compact"
                variant="outlined"
                class="mr-4"
                style="max-width: 300px"
            ></v-text-field>
            <v-btn
                :color="autoRefresh ? 'success' : undefined"
                :variant="autoRefresh ? 'tonal' : 'text'"
                icon
                @click="toggleAutoRefresh"
                class="mr-2"
                :title="
                    autoRefresh ? 'Auto-refresh ON (5s)' : 'Auto-refresh OFF'
                "
            >
                <v-icon>mdi-autorenew</v-icon>
            </v-btn>
            <v-btn
                color="primary"
                icon
                variant="text"
                @click="fetchProcesses"
                :loading="loading"
            >
                <v-icon>mdi-refresh</v-icon>
            </v-btn>
        </v-card-title>

        <v-data-table
            :headers="headers"
            :items="processes"
            :search="search"
            :loading="loading"
            density="compact"
            class="elevation-0 border rounded"
            hover
        >
            <template v-slot:item.pid="{ item }">
                <span class="font-weight-medium">{{ item.pid }}</span>
            </template>

            <template v-slot:item.type="{ item }">
                <v-chip size="x-small" label>
                    {{ getTypeLabel(item.type) }}
                </v-chip>
            </template>

            <template v-slot:item.status="{ item }">
                <v-chip
                    :color="getStatusColor(item.status)"
                    size="x-small"
                    class="text-uppercase font-weight-bold"
                >
                    {{ item.status }}
                </v-chip>
            </template>

            <template v-slot:item.memory="{ item }">
                <div class="d-flex align-center justify-end">
                    <span class="mr-2 text-caption text-medium-emphasis">
                        {{ formatMemory(item.memory) }}
                    </span>
                    <v-progress-linear
                        :model-value="
                            Math.min((item.memory / (1024 * 1024)) * 10, 100)
                        "
                        color="primary"
                        height="4"
                        rounded
                        style="width: 50px"
                    ></v-progress-linear>
                </div>
            </template>

            <template v-slot:item.cpu_time="{ item }">
                {{ formatCpuTime(item.cpu_time) }}
            </template>
        </v-data-table>
    </v-card>
</template>

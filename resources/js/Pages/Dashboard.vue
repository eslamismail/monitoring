<script setup>
import { ref, reactive, onMounted, onUnmounted, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import { useTheme } from "vuetify";
import moment from "moment";

const props = defineProps({
    stats: Object,
    incidents: Array,
    devices: Array,
});

const theme = useTheme();
const isDark = computed(() => theme.global.current.value.dark);

// Reactive state for real-time updates
const liveStats = reactive({
    devices: { ...props.stats?.devices },
    incidents: props.stats?.incidents || 0,
    avgCpu: props.stats?.avgCpu || 0,
    avgMemory: props.stats?.avgMemory || 0,
});

// Reactive chart history
const chartHistory = reactive({
    cpu: [...(props.stats?.history?.cpu || [])],
    memory: [...(props.stats?.history?.memory || [])],
});

const liveDevices = ref([...(props.devices || [])]);
const liveIncidents = ref([...(props.incidents || [])]);
const lastUpdated = ref(new Date());
const isConnected = ref(false);

// Theme-aware chart base options
const chartOptions = computed(() => ({
    chart: {
        backgroundColor: "transparent",
        style: {
            fontFamily: "Inter, sans-serif",
        },
    },
    title: { text: null },
    credits: { enabled: false },
    xAxis: {
        type: "datetime",
        labels: {
            style: { color: isDark.value ? "#94A3B8" : "#64748B" },
            formatter: function () {
                return moment(this.value).format("HH:mm");
            },
        },
        lineColor: isDark.value ? "#1E3048" : "#CBD5E1",
        tickColor: isDark.value ? "#1E3048" : "#CBD5E1",
        gridLineColor: isDark.value ? "#1E3048" : "#F1F5F9",
    },
    yAxis: {
        title: { text: null },
        labels: {
            style: { color: isDark.value ? "#94A3B8" : "#64748B" },
        },
        gridLineColor: isDark.value ? "#1E3048" : "#E2E8F0",
        max: 100,
        min: 0,
    },
    tooltip: {
        shared: true,
        useHTML: true,
        backgroundColor: isDark.value
            ? "rgba(22, 32, 50, 0.95)"
            : "rgba(255, 255, 255, 0.95)",
        borderColor: isDark.value ? "#1E3048" : "#E2E8F0",
        style: {
            color: isDark.value ? "#E2E8F0" : "#1E293B",
        },
        formatter: function () {
            const textColor = isDark.value ? "#E2E8F0" : "#1E293B";
            const subColor = isDark.value ? "#94A3B8" : "#64748B";
            let s = `<span style="font-size: 10px; color: ${subColor}">${moment(
                this.x,
            ).format("MMM D, HH:mm:ss")}</span><br/>`;
            this.points.forEach((point) => {
                s += `<span style="color:${point.color}">\u25CF</span> <span style="color: ${textColor}">${point.series.name}: <b>${point.y.toFixed(1)}%</b></span><br/>`;
            });
            return s;
        },
    },
    legend: {
        itemStyle: { color: isDark.value ? "#CBD5E1" : "#374151" },
        itemHoverStyle: { color: isDark.value ? "#F1F5F9" : "#111827" },
    },
    plotOptions: {
        series: {
            lineWidth: 2.5,
            marker: { enabled: false },
            states: {
                hover: { lineWidth: 3.5 },
            },
        },
    },
}));

const cpuChartOptions = computed(() => ({
    ...chartOptions.value,
    series: [
        {
            name: "Avg CPU Load",
            data: chartHistory.cpu,
            color: isDark.value ? "#38BDF8" : "#0284C7",
            fillColor: {
                linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                stops: [
                    [
                        0,
                        isDark.value
                            ? "rgba(56, 189, 248, 0.3)"
                            : "rgba(2, 132, 199, 0.3)",
                    ],
                    [
                        1,
                        isDark.value
                            ? "rgba(56, 189, 248, 0.0)"
                            : "rgba(2, 132, 199, 0.0)",
                    ],
                ],
            },
            type: "area",
        },
    ],
}));

const memoryChartOptions = computed(() => ({
    ...chartOptions.value,
    series: [
        {
            name: "Avg Memory Usage",
            data: chartHistory.memory,
            color: isDark.value ? "#A78BFA" : "#7C3AED",
            fillColor: {
                linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                stops: [
                    [
                        0,
                        isDark.value
                            ? "rgba(167, 139, 250, 0.3)"
                            : "rgba(124, 58, 237, 0.3)",
                    ],
                    [
                        1,
                        isDark.value
                            ? "rgba(167, 139, 250, 0.0)"
                            : "rgba(124, 58, 237, 0.0)",
                    ],
                ],
            },
            type: "area",
        },
    ],
}));

const deviceStatusChartOptions = computed(() => ({
    chart: {
        type: "pie",
        backgroundColor: "transparent",
        height: 280,
    },
    title: { text: null },
    credits: { enabled: false },
    plotOptions: {
        pie: {
            allowPointSelect: true,
            cursor: "pointer",
            dataLabels: {
                enabled: false,
            },
            showInLegend: true,
            innerSize: "65%",
            borderWidth: 0,
        },
    },
    legend: {
        itemStyle: { color: isDark.value ? "#CBD5E1" : "#374151" },
    },
    series: [
        {
            name: "Devices",
            colorByPoint: true,
            data: [
                {
                    name: "Online",
                    y: liveStats.devices?.online || 0,
                    color: isDark.value ? "#34D399" : "#059669",
                },
                {
                    name: "Offline",
                    y: liveStats.devices?.offline || 0,
                    color: isDark.value ? "#F87171" : "#DC2626",
                },
                {
                    name: "Warning",
                    y: liveStats.devices?.warning || 0,
                    color: isDark.value ? "#FBBF24" : "#D97706",
                },
                {
                    name: "Critical",
                    y: liveStats.devices?.critical || 0,
                    color: isDark.value ? "#FB923C" : "#EA580C",
                },
            ],
        },
    ],
}));

// Echo channel subscription using Laravel Reverb
let dashboardChannel = null;

onMounted(() => {
    // Subscribe to the dashboard channel for real-time updates
    if (window.Echo) {
        dashboardChannel = window.Echo.private("dashboard");

        dashboardChannel.listen(".metrics.updated", (event) => {
            lastUpdated.value = new Date();

            // Update device status in the list
            const deviceIndex = liveDevices.value.findIndex(
                (d) => d.id === event.device_id,
            );
            if (deviceIndex !== -1) {
                liveDevices.value[deviceIndex].status = event.status;
            }

            // Update average metrics from the event (Global Stats)
            if (event.global_stats) {
                const timestamp = new Date(event.updated_at).getTime();

                // CPU
                if (event.global_stats.cpu !== undefined) {
                    liveStats.avgCpu = Math.round(event.global_stats.cpu);
                    chartHistory.cpu.push([timestamp, event.global_stats.cpu]);
                }

                // Memory
                if (event.global_stats.memory !== undefined) {
                    liveStats.avgMemory = Math.round(event.global_stats.memory);
                    chartHistory.memory.push([
                        timestamp,
                        event.global_stats.memory,
                    ]);
                }
            }

            // Recalculate device stats
            const onlineCount = liveDevices.value.filter(
                (d) => d.status === "online",
            ).length;
            const warningCount = liveDevices.value.filter(
                (d) => d.status === "warning",
            ).length;
            const criticalCount = liveDevices.value.filter(
                (d) => d.status === "critical",
            ).length;
            const offlineCount = liveDevices.value.filter(
                (d) => d.status === "offline",
            ).length;

            liveStats.devices = {
                total: liveDevices.value.length,
                online: onlineCount,
                warning: warningCount,
                critical: criticalCount,
                offline: offlineCount,
            };
        });

        dashboardChannel.listen(".alert.triggered", (event) => {
            lastUpdated.value = new Date();

            // Add the new incident to the list
            const newIncident = {
                id: event.incident_id,
                device_name: event.device_name,
                message: event.message,
                severity: event.severity,
                status: event.status,
                triggered_at: event.triggered_at,
            };

            liveIncidents.value.unshift(newIncident);
            liveStats.incidents = (liveStats.incidents || 0) + 1;
        });

        // Connection status monitoring
        if (window.Echo.connector && window.Echo.connector.pusher) {
            window.Echo.connector.pusher.connection.bind("connected", () => {
                isConnected.value = true;
            });

            window.Echo.connector.pusher.connection.bind("disconnected", () => {
                isConnected.value = false;
            });
        }
    }
});

onUnmounted(() => {
    // Clean up the Echo subscription
    if (dashboardChannel) {
        window.Echo.leave("dashboard");
    }
});

const getStatusColor = (status) => {
    const colors = {
        online: "success",
        offline: "grey",
        warning: "warning",
        critical: "error",
        unknown: "grey",
    };
    return colors[status] || "grey";
};

const getStatusIcon = (status) => {
    const icons = {
        online: "mdi-check-circle",
        offline: "mdi-power-off",
        warning: "mdi-alert",
        critical: "mdi-alert-octagon",
        unknown: "mdi-help-circle",
    };
    return icons[status] || "mdi-help-circle";
};

const getSeverityColor = (severity) => {
    const colors = {
        info: "info",
        warning: "warning",
        critical: "error",
    };
    return colors[severity] || "grey";
};

const getMetricColor = (value) => {
    if (value > 80) return "error";
    if (value > 60) return "warning";
    return "success";
};
</script>

<template>
    <Head title="Dashboard" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex flex-wrap align-center justify-space-between mb-6">
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Dashboard</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Real-time overview of your network infrastructure
                </p>
            </div>
            <div class="d-flex align-center gap-3 mt-3 mt-md-0">
                <v-chip
                    :color="isConnected ? 'success' : 'grey'"
                    variant="tonal"
                    size="small"
                    :prepend-icon="
                        isConnected ? 'mdi-broadcast' : 'mdi-broadcast-off'
                    "
                >
                    {{ isConnected ? "Live" : "Connecting..." }}
                </v-chip>
                <v-chip
                    variant="tonal"
                    size="small"
                    prepend-icon="mdi-clock-outline"
                    class="font-tabular"
                >
                    {{ $moment(lastUpdated).fromNow() }}
                </v-chip>
                <v-btn
                    color="primary"
                    prepend-icon="mdi-plus"
                    @click="router.visit(route('devices.create'))"
                    elevation="0"
                >
                    Add Device
                </v-btn>
            </div>
        </div>

        <!-- Charts Row -->
        <v-row class="mb-6">
            <!-- CPU Chart -->
            <v-col cols="12" md="6">
                <v-card class="h-100 pa-4">
                    <div class="d-flex align-center justify-space-between mb-4">
                        <div class="d-flex align-center gap-3">
                            <v-avatar color="primary" size="40" variant="tonal">
                                <v-icon size="20">mdi-chip</v-icon>
                            </v-avatar>
                            <div>
                                <div class="text-body-1 font-weight-bold">
                                    CPU Load
                                </div>
                                <div class="text-caption text-medium-emphasis">
                                    Avg across all devices (24h)
                                </div>
                            </div>
                        </div>
                        <v-chip
                            :color="getMetricColor(liveStats.avgCpu)"
                            variant="tonal"
                            class="font-weight-bold font-tabular"
                        >
                            {{ liveStats.avgCpu }}%
                        </v-chip>
                    </div>
                    <highcharts
                        :options="cpuChartOptions"
                        ref="cpuChart"
                    ></highcharts>
                </v-card>
            </v-col>

            <!-- Memory Chart -->
            <v-col cols="12" md="6">
                <v-card class="h-100 pa-4">
                    <div class="d-flex align-center justify-space-between mb-4">
                        <div class="d-flex align-center gap-3">
                            <v-avatar
                                color="secondary"
                                size="40"
                                variant="tonal"
                            >
                                <v-icon size="20">mdi-memory</v-icon>
                            </v-avatar>
                            <div>
                                <div class="text-body-1 font-weight-bold">
                                    Memory Usage
                                </div>
                                <div class="text-caption text-medium-emphasis">
                                    Avg across all devices (24h)
                                </div>
                            </div>
                        </div>
                        <v-chip
                            :color="getMetricColor(liveStats.avgMemory)"
                            variant="tonal"
                            class="font-weight-bold font-tabular"
                        >
                            {{ liveStats.avgMemory }}%
                        </v-chip>
                    </div>
                    <highcharts
                        :options="memoryChartOptions"
                        ref="memoryChart"
                    ></highcharts>
                </v-card>
            </v-col>
        </v-row>

        <v-row class="mb-6">
            <!-- Device Status Donut -->
            <v-col cols="12" md="4">
                <v-card class="h-100 pa-4">
                    <div class="d-flex align-center gap-3 mb-2">
                        <v-avatar color="info" size="40" variant="tonal">
                            <v-icon size="20">mdi-lan</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-bold">
                                Device Health
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Status distribution
                            </div>
                        </div>
                    </div>
                    <highcharts
                        :options="deviceStatusChartOptions"
                        ref="deviceStatusChart"
                    ></highcharts>

                    <v-divider class="my-3"></v-divider>
                    <div class="d-flex justify-space-around text-center">
                        <div>
                            <div class="text-h5 font-weight-bold font-tabular">
                                {{ liveStats.devices?.total || 0 }}
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Total
                            </div>
                        </div>
                        <div>
                            <div
                                class="text-h5 font-weight-bold text-success font-tabular"
                            >
                                {{ liveStats.devices?.online || 0 }}
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Online
                            </div>
                        </div>
                        <div>
                            <div
                                class="text-h5 font-weight-bold text-error font-tabular"
                            >
                                {{
                                    (liveStats.devices?.offline || 0) +
                                    (liveStats.devices?.critical || 0)
                                }}
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Issues
                            </div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <!-- Active Incidents List -->
            <v-col cols="12" md="8">
                <v-card class="h-100">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <div class="d-flex align-center gap-3">
                            <v-avatar color="error" size="40" variant="tonal">
                                <v-icon size="20"
                                    >mdi-alert-circle-outline</v-icon
                                >
                            </v-avatar>
                            <div>
                                <div class="text-body-1 font-weight-bold">
                                    Active Incidents
                                </div>
                                <div class="text-caption text-medium-emphasis">
                                    Requiring attention
                                </div>
                            </div>
                        </div>
                        <v-spacer />
                        <v-btn
                            variant="text"
                            size="small"
                            @click="router.visit(route('incidents.index'))"
                            append-icon="mdi-arrow-right"
                        >
                            View All
                        </v-btn>
                    </v-card-title>

                    <v-card-text class="pa-0" v-if="liveIncidents.length === 0">
                        <div class="empty-state pa-8 text-center">
                            <v-icon size="56" color="success" class="mb-4"
                                >mdi-check-circle-outline</v-icon
                            >
                            <h3 class="text-h6 font-weight-medium mb-2">
                                All Clear
                            </h3>
                            <p class="text-body-2 text-medium-emphasis">
                                No active incidents — All systems operational
                            </p>
                        </div>
                    </v-card-text>

                    <v-list v-else lines="two" class="pa-2">
                        <v-list-item
                            v-for="incident in liveIncidents.slice(0, 5)"
                            :key="incident.id"
                            @click="
                                router.visit(
                                    route('incidents.show', incident.id),
                                )
                            "
                            rounded="lg"
                            class="mb-1"
                            style="cursor: pointer"
                        >
                            <template v-slot:prepend>
                                <v-avatar
                                    :color="getSeverityColor(incident.severity)"
                                    size="40"
                                    variant="tonal"
                                    class="mr-3"
                                >
                                    <v-icon size="20">
                                        {{
                                            incident.severity === "critical"
                                                ? "mdi-alert-octagon"
                                                : "mdi-alert"
                                        }}
                                    </v-icon>
                                </v-avatar>
                            </template>
                            <v-list-item-title class="font-weight-medium">
                                {{ incident.device_name }}
                            </v-list-item-title>
                            <v-list-item-subtitle class="text-caption">
                                {{ incident.message }}
                            </v-list-item-subtitle>
                            <template v-slot:append>
                                <div class="text-right">
                                    <v-chip
                                        :color="
                                            getSeverityColor(incident.severity)
                                        "
                                        size="x-small"
                                        class="severity-badge mb-1"
                                    >
                                        {{ incident.severity }}
                                    </v-chip>
                                    <div
                                        class="text-caption text-medium-emphasis"
                                    >
                                        {{
                                            $moment(
                                                incident.triggered_at,
                                            ).fromNow()
                                        }}
                                    </div>
                                </div>
                            </template>
                        </v-list-item>
                    </v-list>
                </v-card>
            </v-col>
        </v-row>

        <!-- Monitored Devices -->
        <v-row>
            <v-col cols="12">
                <v-card class="pa-4">
                    <div class="d-flex align-center justify-space-between mb-4">
                        <div class="d-flex align-center gap-3">
                            <v-avatar color="primary" size="40" variant="tonal">
                                <v-icon size="20">mdi-server-network</v-icon>
                            </v-avatar>
                            <div class="text-body-1 font-weight-bold">
                                Monitored Devices
                            </div>
                        </div>
                        <v-btn
                            variant="text"
                            size="small"
                            @click="router.visit(route('devices.index'))"
                            append-icon="mdi-arrow-right"
                        >
                            Manage Devices
                        </v-btn>
                    </div>

                    <div class="d-flex flex-wrap gap-2">
                        <v-tooltip
                            v-for="device in liveDevices"
                            :key="device.id"
                            location="top"
                        >
                            <template v-slot:activator="{ props }">
                                <v-chip
                                    v-bind="props"
                                    :color="getStatusColor(device.status)"
                                    @click="
                                        router.visit(
                                            route('devices.show', device.id),
                                        )
                                    "
                                    variant="outlined"
                                    class="device-chip font-weight-medium"
                                    style="cursor: pointer"
                                >
                                    <v-icon start size="14">{{
                                        getStatusIcon(device.status)
                                    }}</v-icon>
                                    {{ device.name }}
                                </v-chip>
                            </template>
                            <div class="text-center">
                                <div class="font-weight-bold">
                                    {{ device.name }}
                                </div>
                                <div class="text-caption" style="opacity: 0.7">
                                    {{ device.ip_address }}
                                </div>
                                <div
                                    class="text-uppercase text-caption font-weight-bold mt-1"
                                >
                                    {{ device.status }}
                                </div>
                            </div>
                        </v-tooltip>
                    </div>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.device-chip {
    transition: all 0.2s ease;
}

.device-chip:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}
</style>

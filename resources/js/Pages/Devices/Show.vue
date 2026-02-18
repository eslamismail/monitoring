<script setup>
import { computed, ref, reactive, onMounted, onUnmounted } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import DeviceProcesses from "./Partials/DeviceProcesses.vue";
import DeviceNetwork from "./Partials/DeviceNetwork.vue";
import { useTheme } from "vuetify";
import moment from "moment";

const theme = useTheme();
const isDark = computed(() => theme.global.current.value.dark);

const props = defineProps({
    device: Object,
    metrics: Object,
    latestMetrics: Object,
    incidents: Array,
});

const activeTab = ref("overview");

// Reactive state for real-time updates
const liveDevice = reactive({ ...props.device });
const liveLatestMetrics = reactive({ ...props.latestMetrics });
const liveIncidents = ref([...(props.incidents || [])]);
const liveNetworkStats = reactive({});
const lastUpdated = ref(new Date());
const isConnected = ref(false);
let deviceChannel = null;

// Reactive history for charts
const history = reactive({
    cpu: props.metrics?.cpu?.map((m) => [m.timestamp, m.value]) || [],
    memory: props.metrics?.memory?.map((m) => [m.timestamp, m.value]) || [],
    gpu: props.metrics?.gpu?.map((m) => [m.timestamp, m.value]) || [],
    disk:
        props.metrics?.disk?.reduce((acc, m) => {
            const id = m.identifier || "root";
            if (!acc[id]) acc[id] = [];
            acc[id].push([m.timestamp, m.value]);
            return acc;
        }, {}) || {},
});

const commonChartOptions = computed(() => ({
    chart: {
        backgroundColor: "transparent",
        style: { fontFamily: "Inter, sans-serif" },
        height: 250,
    },
    title: { text: null },
    credits: { enabled: false },
    xAxis: {
        type: "datetime",
        labels: {
            style: { color: isDark.value ? "#94A3B8" : "#64748B" },
            formatter: function () {
                return moment(this.value).format("hh:mm A");
            },
        },
        lineColor: isDark.value ? "#1E3048" : "#CBD5E1",
        tickColor: isDark.value ? "#1E3048" : "#CBD5E1",
        gridLineWidth: 0,
    },
    yAxis: {
        title: { text: null },
        labels: {
            style: { color: isDark.value ? "#94A3B8" : "#64748B" },
            format: "{value}%",
        },
        gridLineColor: isDark.value ? "#1E3048" : "#E2E8F0",
        min: 0,
        max: 100,
    },
    tooltip: {
        shared: true,
        useHTML: true,
        borderRadius: 8,
        backgroundColor: isDark.value
            ? "rgba(22, 32, 50, 0.95)"
            : "rgba(255, 255, 255, 0.95)",
        borderColor: isDark.value ? "#1E3048" : "#E2E8F0",
        borderWidth: 1,
        shadow: !isDark.value,
        style: {
            fontSize: "12px",
            color: isDark.value ? "#E2E8F0" : "#1E293B",
        },
        formatter: function () {
            const sub = isDark.value ? "#94A3B8" : "#64748B";
            const txt = isDark.value ? "#E2E8F0" : "#1E293B";
            let s = `<span style="font-size: 10px; color: ${sub}">${moment(
                this.x,
            ).format("MMM D, HH:mm:ss")}</span><br/>`;
            this.points.forEach((point) => {
                s += `<span style="color:${point.color}">\u25CF</span> <span style="color: ${txt}">${point.series.name}: <b>${point.y.toFixed(1)}%</b></span><br/>`;
            });
            return s;
        },
    },
    legend: {
        enabled: false,
        itemStyle: { color: isDark.value ? "#CBD5E1" : "#374151" },
    },
    plotOptions: {
        area: {
            fillOpacity: 0.2,
            marker: { enabled: false, radius: 2 },
            lineWidth: 2.5,
            states: { hover: { lineWidth: 3.5 } },
            threshold: null,
        },
    },
}));

const cpuChartOptions = computed(() => ({
    ...commonChartOptions.value,
    series: [
        {
            type: "area",
            name: "CPU Load",
            data: history.cpu,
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
        },
    ],
}));

const memoryChartOptions = computed(() => ({
    ...commonChartOptions.value,
    series: [
        {
            type: "area",
            name: "Memory Usage",
            data: history.memory,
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
        },
    ],
}));

const gpuChartOptions = computed(() => ({
    ...commonChartOptions.value,
    series: [
        {
            type: "area",
            name: "GPU Usage",
            data: history.gpu,
            color: isDark.value ? "#F472B6" : "#DB2777",
            fillColor: {
                linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                stops: [
                    [
                        0,
                        isDark.value
                            ? "rgba(244, 114, 182, 0.3)"
                            : "rgba(219, 39, 119, 0.3)",
                    ],
                    [
                        1,
                        isDark.value
                            ? "rgba(244, 114, 182, 0.0)"
                            : "rgba(219, 39, 119, 0.0)",
                    ],
                ],
            },
        },
    ],
}));

const diskChartOptions = computed(() => {
    const series = Object.keys(history.disk).map((key) => ({
        type: "line", // Use line for multiple disks to avoid clutter
        name: key === "root" ? "Disk Usage" : key,
        data: history.disk[key],
    }));

    return {
        ...commonChartOptions.value,
        legend: { enabled: series.length > 1 },
        series: series,
    };
});

const diskMetrics = computed(() => {
    const disk = liveLatestMetrics?.disk;
    if (!disk) return [];

    // Check if it's a single metric (has value property)
    if (disk.value !== undefined) {
        return [{ name: "Disk", ...disk }];
    }

    // Multiple metrics keyed by identifier
    return Object.entries(disk).map(([name, data]) => ({
        name,
        ...data,
    }));
});

const diskPieOptions = computed(() => {
    const metrics = diskMetrics.value;
    if (!metrics || metrics.length === 0) return [];

    return metrics.map((metric) => {
        const used = parseFloat(metric.value);
        const free = 100 - used;
        const name = metric.name === "root" ? "Root (/)" : metric.name;

        return {
            chart: {
                type: "pie",
                backgroundColor: "transparent",
                height: 200,
            },
            title: { text: null },
            credits: { enabled: false },
            plotOptions: {
                pie: {
                    allowPointSelect: true,
                    cursor: "pointer",
                    dataLabels: { enabled: false },
                    showInLegend: true,
                    innerSize: "50%",
                },
            },
            tooltip: {
                pointFormat: "{series.name}: <b>{point.percentage:.1f}%</b>",
            },
            series: [
                {
                    name: name,
                    colorByPoint: true,
                    data: [
                        {
                            name: "Used",
                            y: used,
                            color:
                                used > 90
                                    ? isDark.value
                                        ? "#F87171"
                                        : "#DC2626"
                                    : used > 75
                                      ? isDark.value
                                          ? "#FBBF24"
                                          : "#D97706"
                                      : isDark.value
                                        ? "#34D399"
                                        : "#059669",
                        },
                        {
                            name: "Free",
                            y: free,
                            color: isDark.value ? "#1E3048" : "#E2E8F0",
                        },
                    ],
                },
            ],
        };
    });
});

onMounted(() => {
    // Subscribe to the device-specific channel for real-time updates
    if (window.Echo) {
        deviceChannel = window.Echo.private(`device.${props.device.id}`);

        deviceChannel.listen(".metrics.updated", (event) => {
            console.log("Device metrics updated:", event);
            isConnected.value = true;
            lastUpdated.value = new Date();

            // Update device status
            if (event.status) {
                liveDevice.status = event.status;
                liveDevice.last_polled_at = event.last_polled_at;
            }

            // Parse the flat metrics array
            if (event.metrics && Array.isArray(event.metrics)) {
                event.metrics.forEach((metric) => {
                    const timestamp = new Date().getTime(); // Browser time for chart sync

                    // CPU
                    if (metric.type === "cpu") {
                        liveLatestMetrics.cpu = metric;
                        history.cpu.push([timestamp, metric.value]);
                        // Keep last 1 hour of data
                        const oneHourAgo = timestamp - 3600 * 1000;
                        history.cpu = history.cpu.filter(
                            (p) => p[0] > oneHourAgo,
                        );
                    }

                    // Memory
                    else if (metric.type === "memory") {
                        liveLatestMetrics.memory = metric;
                        history.memory.push([timestamp, metric.value]);
                        // Keep last 1 hour of data
                        const oneHourAgo = timestamp - 3600 * 1000;
                        history.memory = history.memory.filter(
                            (p) => p[0] > oneHourAgo,
                        );
                    }

                    // GPU
                    else if (metric.type === "gpu") {
                        liveLatestMetrics.gpu = metric;
                        history.gpu.push([timestamp, metric.value]);
                        // Keep last 1 hour of data
                        const oneHourAgo = timestamp - 3600 * 1000;
                        history.gpu = history.gpu.filter(
                            (p) => p[0] > oneHourAgo,
                        );
                    }

                    // Disk
                    else if (metric.type === "disk") {
                        const id = metric.identifier || "root";
                        // Update live metrics
                        if (!liveLatestMetrics.disk)
                            liveLatestMetrics.disk = {};
                        // Handle structure if it was a single object before
                        if (liveLatestMetrics.disk.value !== undefined) {
                            liveLatestMetrics.disk = { [id]: metric };
                        } else {
                            liveLatestMetrics.disk[id] = metric;
                        }

                        // Update history
                        if (!history.disk[id]) history.disk[id] = [];
                        history.disk[id].push([timestamp, metric.value]);
                        if (history.disk[id].length > 20)
                            history.disk[id].shift();
                    }

                    // Network
                    else if (
                        metric.type === "network_in" ||
                        metric.type === "network_out"
                    ) {
                        const iface = metric.identifier || "eth0"; // fallback
                        if (!liveNetworkStats[iface])
                            liveNetworkStats[iface] = {};

                        if (metric.type === "network_in") {
                            liveNetworkStats[iface].in = metric;
                        } else {
                            liveNetworkStats[iface].out = metric;
                        }
                    }

                    // Uptime
                    else if (metric.type === "uptime") {
                        liveLatestMetrics.uptime = metric;
                    }
                });
            }
        });
    }
});

onUnmounted(() => {
    // Clean up the Echo subscription
    if (deviceChannel) {
        window.Echo.leave(`device.${props.device.id}`);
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
    const colors = { info: "info", warning: "warning", critical: "error" };
    return colors[severity] || "grey";
};

const formatBytes = (bytes) => {
    if (bytes === 0 || bytes === null || bytes === undefined) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

const formatValue = (type, value) => {
    if (value === null || value === undefined) return "—";

    switch (type) {
        case "cpu":
        case "memory":
        case "disk":
            return `${parseFloat(value).toFixed(1)}%`;
        case "uptime":
            const days = Math.floor(value / 86400);
            const hours = Math.floor((value % 86400) / 3600);
            const mins = Math.floor((value % 3600) / 60);
            if (days > 0) return `${days}d ${hours}h`;
            if (hours > 0) return `${hours}h ${mins}m`;
            return `${mins}m`;
        default:
            return value;
    }
};

const getMetricColor = (value) => {
    if (value > 90) return "error";
    if (value > 75) return "warning";
    return "success";
};

const deleteDevice = () => {
    if (
        confirm(
            `Are you sure you want to delete "${props.device.name}"? This action cannot be undone.`,
        )
    ) {
        router.delete(route("devices.destroy", props.device.id));
    }
};

const isPolling = ref(false);

const pollNow = () => {
    isPolling.value = true;
    router.post(
        route("devices.poll", props.device.id),
        {},
        {
            preserveState: false,
            onFinish: () => {
                isPolling.value = false;
            },
        },
    );
};
</script>

<template>
    <Head :title="device.name" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex flex-wrap align-center mb-6">
            <v-btn
                icon
                variant="text"
                @click="router.visit(route('devices.index'))"
                class="mr-3"
            >
                <v-icon>mdi-arrow-left</v-icon>
            </v-btn>
            <div class="flex-grow-1">
                <div class="d-flex align-center gap-3 mb-1">
                    <v-chip
                        :color="isConnected ? 'success' : 'grey'"
                        variant="tonal"
                        size="small"
                        :prepend-icon="
                            isConnected ? 'mdi-broadcast' : 'mdi-broadcast-off'
                        "
                        class="mr-2"
                    >
                        {{ isConnected ? "Live" : "Connecting..." }}
                    </v-chip>
                    <v-chip
                        :color="getStatusColor(liveDevice.status)"
                        variant="flat"
                        class="text-uppercase font-weight-bold"
                    >
                        <span
                            :class="['status-dot', liveDevice.status, 'mr-2']"
                        ></span>
                        {{ liveDevice.status }}
                    </v-chip>
                    <v-chip
                        v-if="device.group"
                        :color="device.group.color"
                        variant="tonal"
                        class="font-weight-medium"
                    >
                        <v-icon start size="14">mdi-folder</v-icon>
                        {{ device.group.name }}
                    </v-chip>
                    <h1 class="text-h4 font-weight-bold">{{ device.name }}</h1>
                </div>
                <div
                    class="text-body-2 text-medium-emphasis d-flex align-center gap-4"
                >
                    <span>
                        <v-icon size="14" class="mr-1">mdi-ip-network</v-icon>
                        {{ device.ip_address }}
                    </span>
                    <span v-if="device.hostname">
                        <v-icon size="14" class="mr-1">mdi-dns</v-icon>
                        {{ device.hostname }}
                    </span>
                    <span>
                        <v-icon size="14" class="mr-1">mdi-network</v-icon>
                        SNMPv{{ device.snmp_version }}
                    </span>
                </div>
            </div>
            <div class="d-flex gap-2 mt-3 mt-md-0">
                <v-btn
                    variant="tonal"
                    @click="router.visit(route('devices.edit', device.id))"
                >
                    <v-icon start>mdi-pencil</v-icon>
                    Edit
                </v-btn>
                <v-btn variant="tonal" color="error" @click="deleteDevice">
                    <v-icon start>mdi-delete</v-icon>
                    Delete
                </v-btn>
            </div>
        </div>

        <v-row>
            <!-- Main Content -->
            <v-col cols="12" lg="8">
                <v-tabs
                    v-model="activeTab"
                    class="mb-4"
                    color="primary"
                    bg-color="transparent"
                    density="compact"
                >
                    <v-tab value="overview" class="text-capitalize"
                        >Overview</v-tab
                    >
                    <v-tab value="network" class="text-capitalize"
                        >Network</v-tab
                    >
                    <v-tab value="processes" class="text-capitalize"
                        >Processes</v-tab
                    >
                </v-tabs>

                <v-window v-model="activeTab">
                    <v-window-item value="overview">
                        <!-- Metrics Overview -->
                        <div class="mb-6">
                            <div
                                class="d-flex align-center justify-space-between mb-4"
                            >
                                <div>
                                    <h2 class="text-h6 font-weight-bold">
                                        Current Metrics
                                    </h2>
                                    <div
                                        class="text-caption text-medium-emphasis"
                                    >
                                        Real-time performance data
                                    </div>
                                </div>
                                <v-btn
                                    variant="tonal"
                                    size="small"
                                    @click="pollNow"
                                    :loading="isPolling"
                                >
                                    <v-icon start size="16">mdi-refresh</v-icon>
                                    Poll Now
                                </v-btn>
                            </div>
                            <div
                                class="text-caption text-medium-emphasis mb-2 text-right"
                            >
                                Last Polled:
                                {{
                                    moment(liveDevice.last_polled_at).format(
                                        "lll",
                                    )
                                }}
                            </div>

                            <v-row>
                                <!-- CPU -->
                                <v-col cols="12" md="12">
                                    <v-card
                                        class="h-100 pa-4"
                                        variant="outlined"
                                        elevation="1"
                                    >
                                        <div
                                            class="d-flex align-center justify-space-between mb-2"
                                        >
                                            <div class="d-flex align-center">
                                                <v-avatar
                                                    color="info"
                                                    variant="tonal"
                                                    size="32"
                                                    class="mr-2"
                                                >
                                                    <v-icon size="18"
                                                        >mdi-cpu-64-bit</v-icon
                                                    >
                                                </v-avatar>
                                                <div>
                                                    <div
                                                        class="text-subtitle-2 font-weight-bold"
                                                    >
                                                        CPU Load
                                                    </div>
                                                    <div
                                                        class="text-h6 font-weight-bold"
                                                    >
                                                        {{
                                                            formatValue(
                                                                "cpu",
                                                                liveLatestMetrics
                                                                    ?.cpu
                                                                    ?.value,
                                                            )
                                                        }}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        <highcharts
                                            :options="cpuChartOptions"
                                            style="height: 250px"
                                        ></highcharts>
                                    </v-card>
                                </v-col>

                                <!-- Memory -->
                                <v-col cols="12" md="12">
                                    <v-card
                                        class="h-100 pa-4"
                                        variant="outlined"
                                        elevation="1"
                                    >
                                        <div
                                            class="d-flex align-center justify-space-between mb-2"
                                        >
                                            <div class="d-flex align-center">
                                                <v-avatar
                                                    color="purple"
                                                    variant="tonal"
                                                    size="32"
                                                    class="mr-2"
                                                >
                                                    <v-icon size="18"
                                                        >mdi-memory</v-icon
                                                    >
                                                </v-avatar>
                                                <div>
                                                    <div
                                                        class="text-subtitle-2 font-weight-bold"
                                                    >
                                                        Memory Usage
                                                    </div>
                                                    <div
                                                        class="text-h6 font-weight-bold"
                                                    >
                                                        {{
                                                            formatValue(
                                                                "memory",
                                                                liveLatestMetrics
                                                                    ?.memory
                                                                    ?.value,
                                                            )
                                                        }}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        <highcharts
                                            :options="memoryChartOptions"
                                            style="height: 250px"
                                        ></highcharts>
                                    </v-card>
                                </v-col>

                                <!-- GPU -->
                                <v-col cols="12" md="12" v-if="device.gpu_oid">
                                    <v-card
                                        class="h-100 pa-4"
                                        variant="outlined"
                                        elevation="1"
                                    >
                                        <div
                                            class="d-flex align-center justify-space-between mb-2"
                                        >
                                            <div class="d-flex align-center">
                                                <v-avatar
                                                    color="pink"
                                                    variant="tonal"
                                                    size="32"
                                                    class="mr-2"
                                                >
                                                    <v-icon size="18"
                                                        >mdi-expansion-card</v-icon
                                                    >
                                                </v-avatar>
                                                <div>
                                                    <div
                                                        class="text-subtitle-2 font-weight-bold"
                                                    >
                                                        GPU Usage
                                                    </div>
                                                    <div
                                                        class="text-h6 font-weight-bold"
                                                    >
                                                        {{
                                                            formatValue(
                                                                "gpu",
                                                                liveLatestMetrics
                                                                    ?.gpu
                                                                    ?.value,
                                                            )
                                                        }}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        <highcharts
                                            :options="gpuChartOptions"
                                            style="height: 250px"
                                        ></highcharts>
                                    </v-card>
                                </v-col>

                                <!-- Disk -->
                                <v-col cols="12">
                                    <v-card
                                        class="h-100 pa-4"
                                        variant="outlined"
                                        elevation="1"
                                    >
                                        <div
                                            class="d-flex align-center justify-space-between mb-4"
                                        >
                                            <div class="d-flex align-center">
                                                <v-avatar
                                                    color="warning"
                                                    variant="tonal"
                                                    size="32"
                                                    class="mr-2"
                                                >
                                                    <v-icon size="18"
                                                        >mdi-harddisk</v-icon
                                                    >
                                                </v-avatar>
                                                <div>
                                                    <div
                                                        class="text-subtitle-2 font-weight-bold"
                                                    >
                                                        Disk Usage
                                                    </div>
                                                    <div class="text-caption">
                                                        Storage distribution
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <v-row>
                                            <v-col
                                                v-for="(
                                                    options, index
                                                ) in diskPieOptions"
                                                :key="index"
                                                cols="12"
                                                md="6"
                                                lg="4"
                                            >
                                                <div class="text-center mb-2">
                                                    <div
                                                        class="text-body-2 font-weight-bold"
                                                    >
                                                        {{
                                                            options.series[0]
                                                                .name
                                                        }}
                                                    </div>
                                                </div>
                                                <highcharts
                                                    :options="options"
                                                    style="height: 200px"
                                                ></highcharts>
                                            </v-col>
                                            <v-col
                                                v-if="
                                                    diskPieOptions.length === 0
                                                "
                                                cols="12"
                                            >
                                                <div
                                                    class="text-center text-medium-emphasis py-4"
                                                >
                                                    No disk data available
                                                </div>
                                            </v-col>
                                        </v-row>
                                    </v-card>
                                </v-col>
                            </v-row>
                        </div>

                        <!-- Recent Incidents -->
                        <v-card>
                            <v-card-title class="d-flex align-center pa-5 pb-3">
                                <v-avatar
                                    color="error"
                                    size="40"
                                    variant="tonal"
                                    class="mr-3"
                                >
                                    <v-icon size="20">
                                        mdi-alert-circle-outline
                                    </v-icon>
                                </v-avatar>
                                <div>
                                    <div class="text-body-1 font-weight-medium">
                                        Recent Incidents
                                    </div>
                                    <div
                                        class="text-caption text-medium-emphasis"
                                    >
                                        Alert history for this device
                                    </div>
                                </div>
                                <v-spacer />
                                <v-btn
                                    variant="text"
                                    size="small"
                                    @click="
                                        router.visit(
                                            route('incidents.index', {
                                                device: device.id,
                                            }),
                                        )
                                    "
                                    append-icon="mdi-arrow-right"
                                >
                                    View All
                                </v-btn>
                            </v-card-title>

                            <v-card-text
                                v-if="!liveIncidents?.length"
                                class="pa-0"
                            >
                                <div class="empty-state">
                                    <v-icon size="56" color="success"
                                        >mdi-check-circle-outline</v-icon
                                    >
                                    <h3
                                        class="text-h6 font-weight-medium mt-3 mb-1"
                                    >
                                        No Incidents
                                    </h3>
                                    <p
                                        class="text-body-2 text-medium-emphasis mb-0"
                                    >
                                        This device has no recent incidents
                                    </p>
                                </div>
                            </v-card-text>

                            <v-list v-else lines="two" class="pa-2">
                                <v-list-item
                                    v-for="incident in liveIncidents.slice(
                                        0,
                                        5,
                                    )"
                                    :key="incident.id"
                                    @click="
                                        router.visit(
                                            route(
                                                'incidents.show',
                                                incident.id,
                                            ),
                                        )
                                    "
                                    rounded="lg"
                                    class="mb-1"
                                    style="cursor: pointer"
                                >
                                    <template v-slot:prepend>
                                        <v-avatar
                                            :color="
                                                getSeverityColor(
                                                    incident.severity,
                                                )
                                            "
                                            size="40"
                                            variant="tonal"
                                        >
                                            <v-icon size="20">
                                                {{
                                                    incident.severity ===
                                                    "critical"
                                                        ? "mdi-alert-octagon"
                                                        : "mdi-alert"
                                                }}
                                            </v-icon>
                                        </v-avatar>
                                    </template>
                                    <v-list-item-title
                                        class="font-weight-medium"
                                        >{{
                                            incident.message
                                        }}</v-list-item-title
                                    >
                                    <v-list-item-subtitle>
                                        {{
                                            $moment(
                                                incident.triggered_at,
                                            ).fromNow()
                                        }}
                                        •
                                        <v-chip
                                            :color="
                                                incident.status === 'resolved'
                                                    ? 'success'
                                                    : 'warning'
                                            "
                                            size="x-small"
                                        >
                                            {{ incident.status }}
                                        </v-chip>
                                    </v-list-item-subtitle>
                                    <template v-slot:append>
                                        <v-chip
                                            :color="
                                                getSeverityColor(
                                                    incident.severity,
                                                )
                                            "
                                            size="x-small"
                                            class="severity-badge"
                                        >
                                            {{ incident.severity }}
                                        </v-chip>
                                    </template>
                                </v-list-item>
                            </v-list>
                        </v-card>
                    </v-window-item>

                    <v-window-item value="network">
                        <DeviceNetwork :network-metrics="liveNetworkStats" />
                    </v-window-item>

                    <v-window-item value="processes">
                        <DeviceProcesses :device="device" />
                    </v-window-item>
                </v-window>
            </v-col>

            <!-- Device Info Sidebar -->
            <v-col cols="12" lg="4">
                <!-- Device Details -->
                <v-card class="mb-6">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="primary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-information-outline</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium">
                            Device Details
                        </div>
                    </v-card-title>
                    <v-list density="compact" class="pa-2">
                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-ip-network</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >IP Address</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                device.ip_address
                            }}</v-list-item-title>
                        </v-list-item>
                        <v-list-item v-if="device.hostname" rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-dns</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Hostname</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                device.hostname
                            }}</v-list-item-title>
                        </v-list-item>
                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-network</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >SNMP Version</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium"
                                >Version
                                {{ device.snmp_version }}</v-list-item-title
                            >
                        </v-list-item>
                        <v-list-item rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-timer-outline</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Polling Interval</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium"
                                >{{
                                    device.polling_interval
                                }}
                                seconds</v-list-item-title
                            >
                        </v-list-item>
                        <v-list-item v-if="device.last_polled_at" rounded="lg">
                            <template v-slot:prepend>
                                <v-icon color="primary" size="20"
                                    >mdi-clock-outline</v-icon
                                >
                            </template>
                            <v-list-item-subtitle class="text-caption"
                                >Last Polled</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">
                                {{
                                    moment(liveDevice.last_polled_at).format(
                                        "lll",
                                    )
                                }}
                            </v-list-item-title>
                        </v-list-item>
                    </v-list>
                </v-card>

                <!-- System Info -->
                <v-card
                    class="mb-6"
                    v-if="
                        device.sys_name ||
                        device.sys_descr ||
                        device.sys_location
                    "
                >
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="secondary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-server</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium">
                            System Information
                        </div>
                    </v-card-title>
                    <v-list density="compact" class="pa-2">
                        <v-list-item v-if="device.sys_name" rounded="lg">
                            <v-list-item-subtitle class="text-caption"
                                >System Name</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                device.sys_name
                            }}</v-list-item-title>
                        </v-list-item>
                        <v-list-item v-if="device.sys_descr" rounded="lg">
                            <v-list-item-subtitle class="text-caption"
                                >Description</v-list-item-subtitle
                            >
                            <v-list-item-title
                                class="font-weight-medium text-wrap"
                                >{{ device.sys_descr }}</v-list-item-title
                            >
                        </v-list-item>
                        <v-list-item v-if="device.sys_location" rounded="lg">
                            <v-list-item-subtitle class="text-caption"
                                >Location</v-list-item-subtitle
                            >
                            <v-list-item-title class="font-weight-medium">{{
                                device.sys_location
                            }}</v-list-item-title>
                        </v-list-item>
                    </v-list>
                </v-card>

                <!-- Quick Actions -->
                <v-card>
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="warning"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-lightning-bolt</v-icon>
                        </v-avatar>
                        <div class="text-body-1 font-weight-medium">
                            Quick Actions
                        </div>
                    </v-card-title>
                    <v-card-text class="pa-4 pt-0">
                        <v-btn
                            block
                            variant="tonal"
                            color="primary"
                            class="mb-2"
                            @click="
                                router.visit(
                                    route('alerts.create', {
                                        device: device.id,
                                    }),
                                )
                            "
                        >
                            <v-icon start>mdi-bell-plus-outline</v-icon>
                            Create Alert
                        </v-btn>
                        <v-btn
                            block
                            variant="tonal"
                            @click="
                                router.visit(
                                    route('incidents.index', {
                                        device: device.id,
                                    }),
                                )
                            "
                        >
                            <v-icon start>mdi-history</v-icon>
                            Incident History
                        </v-btn>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.text-wrap {
    white-space: normal;
    word-break: break-word;
}
</style>

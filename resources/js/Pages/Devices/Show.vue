<script setup>
import { computed, ref, reactive, onMounted, onUnmounted } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import DeviceProcesses from "./Partials/DeviceProcesses.vue";
import DeviceNetwork from "./Partials/DeviceNetwork.vue";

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

// Echo channel subscription
let deviceChannel = null;

onMounted(() => {
    // Subscribe to the device-specific channel for real-time updates
    if (window.Echo) {
        deviceChannel = window.Echo.private(`device.${props.device.id}`);

        deviceChannel.listen(".metrics.updated", (event) => {
            console.log("Device metrics updated:", event);
            isConnected.value = true;
            lastUpdated.value = new Date();

            // Update device status
            liveDevice.status = event.status;

            // Update metrics from the event
            if (event.metrics) {
                event.metrics.forEach((metric) => {
                    const metadata = metric.metadata
                        ? typeof metric.metadata === "string"
                            ? JSON.parse(metric.metadata)
                            : metric.metadata
                        : {};

                    if (metric.type === "cpu") {
                        liveLatestMetrics.cpu = {
                            value: metric.value,
                            unit: metric.unit,
                        };
                    } else if (metric.type === "memory") {
                        liveLatestMetrics.memory = {
                            value: metric.value,
                            unit: metric.unit,
                            metadata: metadata,
                        };
                    } else if (metric.type === "disk") {
                        if (metric.identifier) {
                            // Initialize if it's not an object of disks yet
                            if (
                                !liveLatestMetrics.disk ||
                                liveLatestMetrics.disk.value !== undefined
                            ) {
                                liveLatestMetrics.disk = {};
                            }
                            liveLatestMetrics.disk[metric.identifier] = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        } else {
                            liveLatestMetrics.disk = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        }
                    } else if (metric.type === "uptime") {
                        liveLatestMetrics.uptime = {
                            value: metric.value,
                            unit: metric.unit,
                        };
                    } else if (
                        metric.type === "network_in" ||
                        metric.type === "network_out"
                    ) {
                        if (metric.identifier) {
                            if (!liveNetworkStats[metric.identifier]) {
                                liveNetworkStats[metric.identifier] = {};
                            }
                            const type =
                                metric.type === "network_in" ? "in" : "out";
                            liveNetworkStats[metric.identifier][type] = {
                                value: metric.value,
                                unit: metric.unit,
                                metadata: metadata,
                            };
                        }
                    }
                });
            }
        });

        deviceChannel.listen(".alert.triggered", (event) => {
            isConnected.value = true;
            lastUpdated.value = new Date();

            const newIncident = {
                id: event.incident_id,
                device_name: event.device_name,
                message: event.message,
                severity: event.severity,
                status: event.status,
                triggered_at: event.triggered_at,
            };

            liveIncidents.value.unshift(newIncident);
        });

        // Connection status monitoring
        window.Echo.connector.pusher.connection.bind("connected", () => {
            isConnected.value = true;
        });

        window.Echo.connector.pusher.connection.bind("disconnected", () => {
            isConnected.value = false;
        });
    }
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

const formatTimeAgo = (date) => {
    if (!date) return "—";
    const now = new Date();
    const diff = Math.floor((now - new Date(date)) / 1000);

    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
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

const pollNow = () => {
    router.post(
        route("devices.poll", props.device.id),
        {},
        {
            preserveState: false,
            onSuccess: () => {
                // Page will be refreshed with new data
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
                        <v-card class="mb-6">
                            <v-card-title class="d-flex align-center pa-5 pb-3">
                                <v-avatar
                                    color="primary"
                                    size="40"
                                    variant="tonal"
                                    class="mr-3"
                                >
                                    <v-icon size="20">mdi-chart-line</v-icon>
                                </v-avatar>
                                <div>
                                    <div class="text-body-1 font-weight-medium">
                                        Current Metrics
                                    </div>
                                    <div
                                        class="text-caption text-medium-emphasis"
                                    >
                                        Real-time performance data
                                    </div>
                                </div>
                                <v-spacer />
                                <v-btn
                                    variant="tonal"
                                    size="small"
                                    @click="pollNow"
                                >
                                    <v-icon start size="16">mdi-refresh</v-icon>
                                    Poll Now
                                </v-btn>
                            </v-card-title>
                            <v-card-text class="pa-5 pt-0">
                                <v-row>
                                    <!-- CPU -->
                                    <v-col cols="12" sm="6">
                                        <v-card
                                            variant="outlined"
                                            class="hover-lift h-100"
                                        >
                                            <v-card-text class="pa-4">
                                                <div
                                                    class="d-flex align-center justify-space-between mb-3"
                                                >
                                                    <div
                                                        class="d-flex align-center"
                                                    >
                                                        <v-avatar
                                                            :color="
                                                                getMetricColor(
                                                                    liveLatestMetrics
                                                                        ?.cpu
                                                                        ?.value,
                                                                )
                                                            "
                                                            size="40"
                                                            variant="tonal"
                                                            class="mr-3"
                                                        >
                                                            <v-icon size="20"
                                                                >mdi-chip</v-icon
                                                            >
                                                        </v-avatar>
                                                        <div>
                                                            <div
                                                                class="text-body-2 font-weight-medium"
                                                            >
                                                                CPU Usage
                                                            </div>
                                                            <div
                                                                class="text-caption text-medium-emphasis"
                                                            >
                                                                Processor load
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div
                                                        class="text-h4 font-weight-bold metric-value"
                                                        :class="`text-${getMetricColor(liveLatestMetrics?.cpu?.value)}`"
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
                                                <v-progress-linear
                                                    :model-value="
                                                        liveLatestMetrics?.cpu
                                                            ?.value || 0
                                                    "
                                                    height="10"
                                                    rounded
                                                    class="progress-glow"
                                                    :color="
                                                        getMetricColor(
                                                            liveLatestMetrics
                                                                ?.cpu?.value,
                                                        )
                                                    "
                                                />
                                            </v-card-text>
                                        </v-card>
                                    </v-col>

                                    <!-- Memory -->
                                    <v-col cols="12" sm="6">
                                        <v-card
                                            variant="outlined"
                                            class="hover-lift h-100"
                                        >
                                            <v-card-text class="pa-4">
                                                <div
                                                    class="d-flex align-center justify-space-between mb-3"
                                                >
                                                    <div
                                                        class="d-flex align-center"
                                                    >
                                                        <v-avatar
                                                            :color="
                                                                getMetricColor(
                                                                    liveLatestMetrics
                                                                        ?.memory
                                                                        ?.value,
                                                                )
                                                            "
                                                            size="40"
                                                            variant="tonal"
                                                            class="mr-3"
                                                        >
                                                            <v-icon size="20"
                                                                >mdi-memory</v-icon
                                                            >
                                                        </v-avatar>
                                                        <div>
                                                            <div
                                                                class="text-body-2 font-weight-medium"
                                                            >
                                                                Memory Usage
                                                            </div>
                                                            <div
                                                                class="text-caption text-medium-emphasis"
                                                            >
                                                                <span
                                                                    v-if="
                                                                        liveLatestMetrics
                                                                            ?.memory
                                                                            ?.metadata
                                                                            ?.used
                                                                    "
                                                                >
                                                                    {{
                                                                        formatBytes(
                                                                            liveLatestMetrics
                                                                                .memory
                                                                                .metadata
                                                                                .used,
                                                                        )
                                                                    }}
                                                                    /
                                                                    {{
                                                                        formatBytes(
                                                                            liveLatestMetrics
                                                                                .memory
                                                                                .metadata
                                                                                .total,
                                                                        )
                                                                    }}
                                                                </span>
                                                                <span v-else
                                                                    >RAM
                                                                    utilization</span
                                                                >
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div
                                                        class="text-h4 font-weight-bold metric-value"
                                                        :class="`text-${getMetricColor(liveLatestMetrics?.memory?.value)}`"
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
                                                <v-progress-linear
                                                    :model-value="
                                                        liveLatestMetrics
                                                            ?.memory?.value || 0
                                                    "
                                                    height="10"
                                                    rounded
                                                    class="progress-glow"
                                                    :color="
                                                        getMetricColor(
                                                            liveLatestMetrics
                                                                ?.memory?.value,
                                                        )
                                                    "
                                                />
                                            </v-card-text>
                                        </v-card>
                                    </v-col>

                                    <!-- Disk -->
                                    <v-col cols="12" sm="6">
                                        <v-card
                                            variant="outlined"
                                            class="hover-lift h-100"
                                        >
                                            <v-card-text class="pa-4">
                                                <div
                                                    v-for="(
                                                        disk, index
                                                    ) in diskMetrics"
                                                    :key="index"
                                                    :class="{
                                                        'mb-4':
                                                            index <
                                                            diskMetrics.length -
                                                                1,
                                                    }"
                                                >
                                                    <div
                                                        class="d-flex align-center justify-space-between mb-2"
                                                    >
                                                        <div
                                                            class="d-flex align-center"
                                                        >
                                                            <v-avatar
                                                                :color="
                                                                    getMetricColor(
                                                                        disk.value,
                                                                    )
                                                                "
                                                                size="32"
                                                                variant="tonal"
                                                                class="mr-2"
                                                            >
                                                                <v-icon
                                                                    size="16"
                                                                    >mdi-harddisk</v-icon
                                                                >
                                                            </v-avatar>
                                                            <div>
                                                                <div
                                                                    class="text-body-2 font-weight-medium"
                                                                >
                                                                    {{
                                                                        disk.name
                                                                    }}
                                                                </div>
                                                                <div
                                                                    class="text-caption text-medium-emphasis"
                                                                >
                                                                    <span
                                                                        v-if="
                                                                            disk
                                                                                .metadata
                                                                                ?.used
                                                                        "
                                                                    >
                                                                        {{
                                                                            formatBytes(
                                                                                disk
                                                                                    .metadata
                                                                                    .used,
                                                                            )
                                                                        }}
                                                                        /
                                                                        {{
                                                                            formatBytes(
                                                                                disk
                                                                                    .metadata
                                                                                    .total,
                                                                            )
                                                                        }}
                                                                    </span>
                                                                    <span
                                                                        v-else
                                                                    >
                                                                        {{
                                                                            disk.name ===
                                                                            "Disk"
                                                                                ? "Storage capacity"
                                                                                : "Partition usage"
                                                                        }}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div
                                                            class="text-body-1 font-weight-bold metric-value"
                                                            :class="`text-${getMetricColor(disk.value)}`"
                                                        >
                                                            {{
                                                                formatValue(
                                                                    "disk",
                                                                    disk.value,
                                                                )
                                                            }}
                                                        </div>
                                                    </div>
                                                    <v-progress-linear
                                                        :model-value="
                                                            disk.value || 0
                                                        "
                                                        height="8"
                                                        rounded
                                                        class="progress-glow"
                                                        :color="
                                                            getMetricColor(
                                                                disk.value,
                                                            )
                                                        "
                                                    />
                                                </div>
                                                <div
                                                    v-if="
                                                        diskMetrics.length === 0
                                                    "
                                                    class="text-center text-medium-emphasis text-caption py-2"
                                                >
                                                    No disk metrics available
                                                </div>
                                            </v-card-text>
                                        </v-card>
                                    </v-col>

                                    <!-- Uptime -->
                                    <v-col cols="12" sm="6">
                                        <v-card
                                            variant="outlined"
                                            class="hover-lift h-100"
                                        >
                                            <v-card-text class="pa-4">
                                                <div
                                                    class="d-flex align-center justify-space-between"
                                                >
                                                    <div
                                                        class="d-flex align-center"
                                                    >
                                                        <v-avatar
                                                            color="success"
                                                            size="40"
                                                            variant="tonal"
                                                            class="mr-3"
                                                        >
                                                            <v-icon size="20"
                                                                >mdi-clock-check</v-icon
                                                            >
                                                        </v-avatar>
                                                        <div>
                                                            <div
                                                                class="text-body-2 font-weight-medium"
                                                            >
                                                                Uptime
                                                            </div>
                                                            <div
                                                                class="text-caption text-medium-emphasis"
                                                            >
                                                                Since last
                                                                reboot
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div
                                                        class="text-h4 font-weight-bold text-success metric-value"
                                                    >
                                                        {{
                                                            formatValue(
                                                                "uptime",
                                                                liveLatestMetrics
                                                                    ?.uptime
                                                                    ?.value,
                                                            )
                                                        }}
                                                    </div>
                                                </div>
                                            </v-card-text>
                                        </v-card>
                                    </v-col>
                                </v-row>
                            </v-card-text>
                        </v-card>

                        <!-- Recent Incidents -->
                        <v-card>
                            <v-card-title class="d-flex align-center pa-5 pb-3">
                                <v-avatar
                                    color="error"
                                    size="40"
                                    variant="tonal"
                                    class="mr-3"
                                >
                                    <v-icon size="20"
                                        >mdi-alert-circle-outline</v-icon
                                    >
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
                                            formatTimeAgo(incident.triggered_at)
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
                                {{ device.last_polled_at }}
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

<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { Head } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    stats: Object,
    incidents: Array,
    devices: Array,
});

// Auto-refresh timer
const refreshInterval = ref(null);
const lastUpdated = ref(new Date());

onMounted(() => {
    // Auto-refresh every 30 seconds
    refreshInterval.value = setInterval(() => {
        lastUpdated.value = new Date();
    }, 30000);
});

onUnmounted(() => {
    if (refreshInterval.value) {
        clearInterval(refreshInterval.value);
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

const formatTimeAgo = (date) => {
    const now = new Date();
    const diff = Math.floor((now - new Date(date)) / 1000);

    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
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
                <v-chip variant="tonal" size="small" prepend-icon="mdi-refresh">
                    Updated {{ formatTimeAgo(lastUpdated) }}
                </v-chip>
                <v-btn
                    color="primary"
                    prepend-icon="mdi-plus"
                    :href="route('devices.create')"
                    elevation="0"
                >
                    Add Device
                </v-btn>
            </div>
        </div>

        <!-- Stats Cards -->
        <v-row class="mb-6">
            <!-- Total Devices -->
            <v-col cols="12" sm="6" lg="3">
                <v-card
                    class="stat-card hover-lift"
                    style="
                        --stat-color-start: #06b6d4;
                        --stat-color-end: #0891b2;
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center justify-space-between">
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-primary"
                                >
                                    {{ stats?.devices?.total || 0 }}
                                </div>
                                <div
                                    class="text-body-2 text-medium-emphasis mt-1"
                                >
                                    Total Devices
                                </div>
                            </div>
                            <v-avatar color="primary" size="56" variant="tonal">
                                <v-icon size="28">mdi-server-network</v-icon>
                            </v-avatar>
                        </div>
                        <v-divider class="my-3" />
                        <div
                            class="d-flex align-center text-caption text-medium-emphasis"
                        >
                            <v-icon size="14" class="mr-1"
                                >mdi-information-outline</v-icon
                            >
                            Monitoring all registered devices
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>

            <!-- Online Devices -->
            <v-col cols="12" sm="6" lg="3">
                <v-card
                    class="stat-card hover-lift"
                    style="
                        --stat-color-start: #34d399;
                        --stat-color-end: #10b981;
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center justify-space-between">
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-success"
                                >
                                    {{ stats?.devices?.online || 0 }}
                                </div>
                                <div
                                    class="text-body-2 text-medium-emphasis mt-1"
                                >
                                    Online
                                </div>
                            </div>
                            <v-avatar color="success" size="56" variant="tonal">
                                <v-icon size="28">mdi-check-network</v-icon>
                            </v-avatar>
                        </div>
                        <v-divider class="my-3" />
                        <div class="d-flex align-center text-caption">
                            <span class="status-dot online mr-2"></span>
                            <span class="text-success"
                                >{{
                                    Math.round(
                                        (stats?.devices?.online /
                                            stats?.devices?.total) *
                                            100,
                                    ) || 0
                                }}% uptime</span
                            >
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>

            <!-- Warning/Critical -->
            <v-col cols="12" sm="6" lg="3">
                <v-card
                    class="stat-card hover-lift"
                    style="
                        --stat-color-start: #fbbf24;
                        --stat-color-end: #f59e0b;
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center justify-space-between">
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-warning"
                                >
                                    {{
                                        (stats?.devices?.warning || 0) +
                                        (stats?.devices?.critical || 0)
                                    }}
                                </div>
                                <div
                                    class="text-body-2 text-medium-emphasis mt-1"
                                >
                                    Issues
                                </div>
                            </div>
                            <v-avatar color="warning" size="56" variant="tonal">
                                <v-icon size="28">mdi-alert-outline</v-icon>
                            </v-avatar>
                        </div>
                        <v-divider class="my-3" />
                        <div class="d-flex align-center gap-3 text-caption">
                            <span class="d-flex align-center">
                                <span class="status-dot warning mr-1"></span>
                                {{ stats?.devices?.warning || 0 }} warning
                            </span>
                            <span class="d-flex align-center">
                                <span class="status-dot critical mr-1"></span>
                                {{ stats?.devices?.critical || 0 }} critical
                            </span>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>

            <!-- Active Incidents -->
            <v-col cols="12" sm="6" lg="3">
                <v-card
                    class="stat-card hover-lift"
                    style="
                        --stat-color-start: #f87171;
                        --stat-color-end: #ef4444;
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center justify-space-between">
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-error"
                                >
                                    {{ stats?.incidents || 0 }}
                                </div>
                                <div
                                    class="text-body-2 text-medium-emphasis mt-1"
                                >
                                    Active Alerts
                                </div>
                            </div>
                            <v-avatar color="error" size="56" variant="tonal">
                                <v-icon size="28"
                                    >mdi-bell-alert-outline</v-icon
                                >
                            </v-avatar>
                        </div>
                        <v-divider class="my-3" />
                        <a
                            :href="route('incidents.index')"
                            class="text-caption text-decoration-none d-flex align-center"
                        >
                            <v-icon size="14" class="mr-1"
                                >mdi-arrow-right</v-icon
                            >
                            View all incidents
                        </a>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Resource Usage -->
        <v-row class="mb-6">
            <v-col cols="12" md="6">
                <v-card class="h-100">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="primary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-chip</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Average CPU
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Across all devices
                            </div>
                        </div>
                        <v-spacer />
                        <span
                            class="text-h5 font-weight-bold"
                            :class="
                                (stats?.avgCpu || 0) > 80
                                    ? 'text-error'
                                    : (stats?.avgCpu || 0) > 60
                                      ? 'text-warning'
                                      : 'text-success'
                            "
                        >
                            {{ stats?.avgCpu || 0 }}%
                        </span>
                    </v-card-title>
                    <v-card-text class="px-5 pb-5">
                        <v-progress-linear
                            :model-value="stats?.avgCpu || 0"
                            height="12"
                            rounded
                            class="progress-glow"
                            :color="
                                (stats?.avgCpu || 0) > 80
                                    ? 'error'
                                    : (stats?.avgCpu || 0) > 60
                                      ? 'warning'
                                      : 'success'
                            "
                        />
                    </v-card-text>
                </v-card>
            </v-col>

            <v-col cols="12" md="6">
                <v-card class="h-100">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="secondary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-memory</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Average Memory
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Across all devices
                            </div>
                        </div>
                        <v-spacer />
                        <span
                            class="text-h5 font-weight-bold"
                            :class="
                                (stats?.avgMemory || 0) > 80
                                    ? 'text-error'
                                    : (stats?.avgMemory || 0) > 60
                                      ? 'text-warning'
                                      : 'text-success'
                            "
                        >
                            {{ stats?.avgMemory || 0 }}%
                        </span>
                    </v-card-title>
                    <v-card-text class="px-5 pb-5">
                        <v-progress-linear
                            :model-value="stats?.avgMemory || 0"
                            height="12"
                            rounded
                            class="progress-glow"
                            :color="
                                (stats?.avgMemory || 0) > 80
                                    ? 'error'
                                    : (stats?.avgMemory || 0) > 60
                                      ? 'warning'
                                      : 'success'
                            "
                        />
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <v-row>
            <!-- Active Incidents -->
            <v-col cols="12" lg="6">
                <v-card class="h-100">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="error"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-alert-circle-outline</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Active Incidents
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Requiring attention
                            </div>
                        </div>
                        <v-spacer />
                        <v-btn
                            variant="text"
                            size="small"
                            :href="route('incidents.index')"
                            append-icon="mdi-arrow-right"
                        >
                            View All
                        </v-btn>
                    </v-card-title>

                    <v-card-text class="pa-0" v-if="incidents?.length === 0">
                        <div class="empty-state">
                            <v-icon size="64" color="success"
                                >mdi-check-circle-outline</v-icon
                            >
                            <h3 class="text-h6 font-weight-medium mt-3 mb-1">
                                All Clear
                            </h3>
                            <p class="text-body-2 text-medium-emphasis mb-0">
                                No active incidents - All systems operational
                            </p>
                        </div>
                    </v-card-text>

                    <v-list v-else lines="two" class="pa-2">
                        <v-list-item
                            v-for="incident in incidents?.slice(0, 5)"
                            :key="incident.id"
                            :href="route('incidents.show', incident.id)"
                            rounded="lg"
                            class="mb-1"
                        >
                            <template v-slot:prepend>
                                <v-avatar
                                    :color="getSeverityColor(incident.severity)"
                                    size="40"
                                    variant="tonal"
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
                            <v-list-item-subtitle class="text-truncate">
                                {{ incident.message }}
                            </v-list-item-subtitle>
                            <template v-slot:append>
                                <div class="text-right">
                                    <v-chip
                                        :color="
                                            getSeverityColor(incident.severity)
                                        "
                                        size="x-small"
                                        class="severity-badge"
                                    >
                                        {{ incident.severity }}
                                    </v-chip>
                                    <div
                                        class="text-caption text-medium-emphasis mt-1"
                                    >
                                        {{ incident.triggered_at }}
                                    </div>
                                </div>
                            </template>
                        </v-list-item>
                    </v-list>
                </v-card>
            </v-col>

            <!-- Device Status Grid -->
            <v-col cols="12" lg="6">
                <v-card class="h-100">
                    <v-card-title class="d-flex align-center pa-5 pb-3">
                        <v-avatar
                            color="primary"
                            size="40"
                            variant="tonal"
                            class="mr-3"
                        >
                            <v-icon size="20">mdi-server-network</v-icon>
                        </v-avatar>
                        <div>
                            <div class="text-body-1 font-weight-medium">
                                Device Status
                            </div>
                            <div class="text-caption text-medium-emphasis">
                                Quick overview
                            </div>
                        </div>
                        <v-spacer />
                        <v-btn
                            variant="text"
                            size="small"
                            :href="route('devices.index')"
                            append-icon="mdi-arrow-right"
                        >
                            View All
                        </v-btn>
                    </v-card-title>

                    <v-card-text class="pa-5 pt-0" v-if="devices?.length === 0">
                        <div class="empty-state">
                            <v-icon size="64" color="primary"
                                >mdi-server-plus</v-icon
                            >
                            <h3 class="text-h6 font-weight-medium mt-3 mb-1">
                                No Devices
                            </h3>
                            <p class="text-body-2 text-medium-emphasis mb-4">
                                Add your first device to start monitoring
                            </p>
                            <v-btn
                                color="primary"
                                :href="route('devices.create')"
                                prepend-icon="mdi-plus"
                            >
                                Add Device
                            </v-btn>
                        </div>
                    </v-card-text>

                    <v-card-text v-else class="pa-5 pt-0">
                        <div class="d-flex flex-wrap ga-2">
                            <v-tooltip
                                v-for="device in devices"
                                :key="device.id"
                                location="top"
                            >
                                <template v-slot:activator="{ props }">
                                    <v-chip
                                        v-bind="props"
                                        :color="getStatusColor(device.status)"
                                        :href="route('devices.show', device.id)"
                                        variant="tonal"
                                        class="device-grid-card"
                                    >
                                        <v-icon start size="12">{{
                                            getStatusIcon(device.status)
                                        }}</v-icon>
                                        {{ device.name }}
                                    </v-chip>
                                </template>
                                <div class="text-center">
                                    <div class="font-weight-medium">
                                        {{ device.name }}
                                    </div>
                                    <div class="text-caption">
                                        {{ device.ip_address }}
                                    </div>
                                    <v-chip
                                        :color="getStatusColor(device.status)"
                                        size="x-small"
                                        class="mt-1"
                                    >
                                        {{ device.status }}
                                    </v-chip>
                                </div>
                            </v-tooltip>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.stat-card::before {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 4px;
    background: linear-gradient(
        90deg,
        var(--stat-color-start),
        var(--stat-color-end)
    );
    border-radius: 16px 16px 0 0;
}
</style>

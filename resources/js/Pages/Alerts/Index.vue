<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    alerts: Object,
    devices: Array,
    filters: Object,
});

const device = ref(props.filters?.device || null);
const severity = ref(props.filters?.severity || null);
const loading = ref(false);

const applyFilters = () => {
    loading.value = true;
    router.get(
        route("alerts.index"),
        {
            device: device.value || undefined,
            severity: severity.value || undefined,
        },
        {
            preserveState: true,
            onFinish: () => (loading.value = false),
        },
    );
};

watch([device, severity], applyFilters);

const getSeverityColor = (severity) => {
    const colors = { info: "info", warning: "warning", critical: "error" };
    return colors[severity] || "grey";
};

const getSeverityIcon = (severity) => {
    const icons = {
        info: "mdi-information",
        warning: "mdi-alert",
        critical: "mdi-alert-octagon",
    };
    return icons[severity] || "mdi-alert";
};

const getOperatorLabel = (op) => {
    const labels = {
        gt: "greater than",
        gte: "at least",
        lt: "less than",
        lte: "at most",
        eq: "equals",
    };
    return labels[op] || op;
};

const getOperatorSymbol = (op) => {
    const symbols = { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=" };
    return symbols[op] || op;
};

const toggleAlert = (alert) => {
    router.post(route("alerts.toggle", alert.id), {}, { preserveState: true });
};

const deleteAlert = (alert) => {
    if (
        confirm(`Delete alert "${alert.name}"? This action cannot be undone.`)
    ) {
        router.delete(route("alerts.destroy", alert.id));
    }
};

const activeCount = computed(
    () => props.alerts?.data?.filter((a) => a.is_active).length || 0,
);
const totalCount = computed(() => props.alerts?.data?.length || 0);
</script>

<template>
    <Head title="Alerts" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex flex-wrap align-center justify-space-between mb-6">
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Alerts</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Configure monitoring thresholds and notifications
                </p>
            </div>
            <div class="d-flex align-center gap-3 mt-3 mt-md-0">
                <v-chip variant="tonal" color="success">
                    <v-icon start size="14">mdi-check-circle</v-icon>
                    {{ activeCount }} Active
                </v-chip>
                <v-btn
                    color="primary"
                    prepend-icon="mdi-plus"
                    @click="router.visit(route('alerts.create'))"
                    elevation="0"
                >
                    New Alert
                </v-btn>
            </div>
        </div>

        <!-- Filters -->
        <v-card class="mb-6">
            <v-card-text class="pa-4">
                <v-row align="center">
                    <v-col cols="12" sm="6" md="4">
                        <v-select
                            v-model="device"
                            label="Filter by Device"
                            :items="[
                                { name: 'All Devices', id: null },
                                ...(devices || []),
                            ]"
                            item-title="name"
                            item-value="id"
                            prepend-inner-icon="mdi-server"
                            hide-details
                            clearable
                        />
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                        <v-select
                            v-model="severity"
                            label="Filter by Severity"
                            :items="[
                                { title: 'All Severities', value: null },
                                { title: 'Info', value: 'info', color: 'info' },
                                {
                                    title: 'Warning',
                                    value: 'warning',
                                    color: 'warning',
                                },
                                {
                                    title: 'Critical',
                                    value: 'critical',
                                    color: 'error',
                                },
                            ]"
                            item-title="title"
                            item-value="value"
                            prepend-inner-icon="mdi-filter-variant"
                            hide-details
                            clearable
                        >
                            <template v-slot:item="{ props, item }">
                                <v-list-item v-bind="props">
                                    <template
                                        v-slot:prepend
                                        v-if="item.raw.color"
                                    >
                                        <v-icon
                                            :color="item.raw.color"
                                            size="small"
                                            >mdi-circle</v-icon
                                        >
                                    </template>
                                </v-list-item>
                            </template>
                        </v-select>
                    </v-col>
                </v-row>
            </v-card-text>
        </v-card>

        <!-- Empty State -->
        <v-card v-if="!alerts?.data?.length" class="text-center pa-12">
            <v-icon size="80" color="primary" class="mb-4"
                >mdi-bell-plus-outline</v-icon
            >
            <h2 class="text-h5 font-weight-medium mb-2">
                No Alerts Configured
            </h2>
            <p
                class="text-body-2 text-medium-emphasis mb-6 mx-auto"
                style="max-width: 400px"
            >
                Create alerts to get notified when metrics exceed thresholds
            </p>
            <v-btn
                color="primary"
                size="large"
                prepend-icon="mdi-plus"
                @click="router.visit(route('alerts.create'))"
            >
                Create Your First Alert
            </v-btn>
        </v-card>

        <!-- Alerts Grid -->
        <v-row v-else>
            <v-col
                v-for="alert in alerts.data"
                :key="alert.id"
                cols="12"
                sm="6"
                lg="4"
            >
                <v-card
                    class="h-100 hover-lift"
                    :class="{ 'border-opacity-50': !alert.is_active }"
                >
                    <v-card-text class="pa-5">
                        <div
                            class="d-flex align-center justify-space-between mb-4"
                        >
                            <v-avatar
                                :color="getSeverityColor(alert.severity)"
                                size="48"
                                variant="tonal"
                            >
                                <v-icon size="24">{{
                                    getSeverityIcon(alert.severity)
                                }}</v-icon>
                            </v-avatar>
                            <v-switch
                                :model-value="alert.is_active"
                                color="success"
                                hide-details
                                density="compact"
                                @update:model-value="toggleAlert(alert)"
                            />
                        </div>

                        <h3
                            class="text-body-1 font-weight-bold mb-1"
                            :class="{ 'text-disabled': !alert.is_active }"
                        >
                            {{ alert.name }}
                        </h3>

                        <div v-if="alert.device">
                            <a
                                @click.prevent="
                                    router.visit(
                                        route('devices.show', alert.device.id),
                                    )
                                "
                                class="text-caption text-decoration-none d-flex align-center mb-3"
                                style="cursor: pointer"
                                :class="
                                    alert.is_active
                                        ? 'text-primary'
                                        : 'text-disabled'
                                "
                            >
                                <v-icon size="12" class="mr-1"
                                    >mdi-server</v-icon
                                >
                                {{ alert.device.name }}
                            </a>
                        </div>
                        <div
                            v-else
                            class="text-caption d-flex align-center mb-3"
                            :class="
                                alert.is_active
                                    ? 'text-success'
                                    : 'text-disabled'
                            "
                        >
                            <v-icon size="12" class="mr-1">mdi-earth</v-icon>
                            Global / All Devices
                        </div>

                        <v-card
                            variant="tonal"
                            :color="
                                alert.is_active
                                    ? getSeverityColor(alert.severity)
                                    : 'grey'
                            "
                            class="mb-4"
                        >
                            <v-card-text class="pa-3 text-center">
                                <div
                                    class="text-caption text-medium-emphasis mb-1"
                                >
                                    Trigger Condition
                                </div>
                                <div class="text-body-1 font-weight-bold">
                                    {{ alert.metric_type }}
                                    {{ getOperatorSymbol(alert.operator) }}
                                    {{ alert.threshold }}
                                </div>
                            </v-card-text>
                        </v-card>

                        <div class="d-flex justify-end gap-1">
                            <v-btn
                                icon
                                size="small"
                                variant="text"
                                @click="
                                    router.visit(route('alerts.edit', alert.id))
                                "
                            >
                                <v-icon size="18">mdi-pencil</v-icon>
                                <v-tooltip activator="parent" location="top"
                                    >Edit</v-tooltip
                                >
                            </v-btn>
                            <v-btn
                                icon
                                size="small"
                                variant="text"
                                color="error"
                                @click="deleteAlert(alert)"
                            >
                                <v-icon size="18">mdi-delete</v-icon>
                                <v-tooltip activator="parent" location="top"
                                    >Delete</v-tooltip
                                >
                            </v-btn>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Pagination -->
        <div v-if="alerts?.last_page > 1" class="d-flex justify-center mt-6">
            <v-pagination
                :length="alerts.last_page"
                :model-value="alerts.current_page"
                @update:model-value="
                    (page) =>
                        router.get(
                            alerts.path,
                            { page, ...filters },
                            { preserveState: true },
                        )
                "
                rounded
            />
        </div>
    </AppLayout>
</template>

<style scoped>
.border-opacity-50 {
    opacity: 0.6;
    filter: saturate(0.4);
    transition: all 0.3s ease;
}

.border-opacity-50:hover {
    opacity: 0.8;
    filter: saturate(0.7);
}
</style>

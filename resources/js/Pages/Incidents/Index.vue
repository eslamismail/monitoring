<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    incidents: Object,
    filters: Object,
    stats: Object,
});

const status = ref(props.filters?.status || null);
const severity = ref(props.filters?.severity || null);
const selected = ref([]);
const loading = ref(false);

const applyFilters = () => {
    loading.value = true;
    router.get(
        route("incidents.index"),
        {
            status: status.value || undefined,
            severity: severity.value || undefined,
        },
        {
            preserveState: true,
            onFinish: () => (loading.value = false),
        },
    );
};

watch([status, severity], applyFilters);

const getStatusColor = (status) => {
    const colors = {
        open: "error",
        acknowledged: "warning",
        resolved: "success",
    };
    return colors[status] || "grey";
};

const getStatusIcon = (status) => {
    const icons = {
        open: "mdi-alert-circle",
        acknowledged: "mdi-eye",
        resolved: "mdi-check-circle",
    };
    return icons[status] || "mdi-help-circle";
};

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

const acknowledge = (incident) => {
    router.post(
        route("incidents.acknowledge", incident.id),
        {},
        { preserveState: true },
    );
};

const resolve = (incident) => {
    router.post(
        route("incidents.resolve", incident.id),
        {},
        { preserveState: true },
    );
};

const bulkAcknowledge = () => {
    if (selected.value.length === 0) return;
    loading.value = true;
    router.post(
        route("incidents.bulk-acknowledge"),
        { ids: selected.value },
        {
            preserveState: true,
            onSuccess: () => (selected.value = []),
            onFinish: () => (loading.value = false),
        },
    );
};

const bulkResolve = () => {
    if (selected.value.length === 0) return;
    loading.value = true;
    router.post(
        route("incidents.bulk-resolve"),
        { ids: selected.value },
        {
            preserveState: true,
            onSuccess: () => (selected.value = []),
            onFinish: () => (loading.value = false),
        },
    );
};

const hasSelection = computed(() => selected.value.length > 0);
</script>

<template>
    <Head title="Incidents" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex flex-wrap align-center justify-space-between mb-6">
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Incidents</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Alert history and incident management
                </p>
            </div>
            <v-slide-x-reverse-transition>
                <div v-if="hasSelection" class="d-flex gap-2 mt-3 mt-md-0">
                    <v-btn
                        variant="tonal"
                        color="warning"
                        :loading="loading"
                        @click="bulkAcknowledge"
                    >
                        <v-icon start>mdi-eye</v-icon>
                        Acknowledge ({{ selected.length }})
                    </v-btn>
                    <v-btn
                        variant="tonal"
                        color="success"
                        :loading="loading"
                        @click="bulkResolve"
                    >
                        <v-icon start>mdi-check-all</v-icon>
                        Resolve ({{ selected.length }})
                    </v-btn>
                </div>
            </v-slide-x-reverse-transition>
        </div>

        <!-- Stats Cards -->
        <v-row class="mb-6">
            <v-col cols="12" sm="4">
                <v-card
                    class="stat-card hover-lift cursor-pointer"
                    style="
                        --stat-color-start: #f87171;
                        --stat-color-end: #ef4444;
                    "
                    @click="
                        status = 'open';
                        applyFilters();
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center">
                            <v-avatar
                                color="error"
                                size="56"
                                variant="tonal"
                                class="mr-4"
                            >
                                <v-icon size="28"
                                    >mdi-alert-circle-outline</v-icon
                                >
                            </v-avatar>
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-error"
                                >
                                    {{ stats?.open || 0 }}
                                </div>
                                <div class="text-body-2 text-medium-emphasis">
                                    Open Incidents
                                </div>
                            </div>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
            <v-col cols="12" sm="4">
                <v-card
                    class="stat-card hover-lift cursor-pointer"
                    style="
                        --stat-color-start: #fbbf24;
                        --stat-color-end: #f59e0b;
                    "
                    @click="
                        status = 'acknowledged';
                        applyFilters();
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center">
                            <v-avatar
                                color="warning"
                                size="56"
                                variant="tonal"
                                class="mr-4"
                            >
                                <v-icon size="28">mdi-eye-outline</v-icon>
                            </v-avatar>
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-warning"
                                >
                                    {{ stats?.acknowledged || 0 }}
                                </div>
                                <div class="text-body-2 text-medium-emphasis">
                                    Acknowledged
                                </div>
                            </div>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
            <v-col cols="12" sm="4">
                <v-card
                    class="stat-card hover-lift cursor-pointer"
                    style="
                        --stat-color-start: #34d399;
                        --stat-color-end: #10b981;
                    "
                    @click="
                        status = 'resolved';
                        applyFilters();
                    "
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-center">
                            <v-avatar
                                color="success"
                                size="56"
                                variant="tonal"
                                class="mr-4"
                            >
                                <v-icon size="28"
                                    >mdi-check-circle-outline</v-icon
                                >
                            </v-avatar>
                            <div>
                                <div
                                    class="text-h3 font-weight-bold text-success"
                                >
                                    {{ stats?.resolved_today || 0 }}
                                </div>
                                <div class="text-body-2 text-medium-emphasis">
                                    Resolved Today
                                </div>
                            </div>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Filters -->
        <v-card class="mb-6">
            <v-card-text class="pa-4">
                <v-row align="center">
                    <v-col cols="12" sm="6" md="4">
                        <v-select
                            v-model="status"
                            label="Status"
                            :items="[
                                { title: 'All Status', value: null },
                                {
                                    title: 'Open',
                                    value: 'open',
                                    icon: 'mdi-alert-circle',
                                    color: 'error',
                                },
                                {
                                    title: 'Acknowledged',
                                    value: 'acknowledged',
                                    icon: 'mdi-eye',
                                    color: 'warning',
                                },
                                {
                                    title: 'Resolved',
                                    value: 'resolved',
                                    icon: 'mdi-check-circle',
                                    color: 'success',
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
                                        v-if="item.raw.icon"
                                    >
                                        <v-icon
                                            :color="item.raw.color"
                                            size="small"
                                            >{{ item.raw.icon }}</v-icon
                                        >
                                    </template>
                                </v-list-item>
                            </template>
                        </v-select>
                    </v-col>
                    <v-col cols="12" sm="6" md="4">
                        <v-select
                            v-model="severity"
                            label="Severity"
                            :items="[
                                { title: 'All Severities', value: null },
                                {
                                    title: 'Info',
                                    value: 'info',
                                    icon: 'mdi-information',
                                    color: 'info',
                                },
                                {
                                    title: 'Warning',
                                    value: 'warning',
                                    icon: 'mdi-alert',
                                    color: 'warning',
                                },
                                {
                                    title: 'Critical',
                                    value: 'critical',
                                    icon: 'mdi-alert-octagon',
                                    color: 'error',
                                },
                            ]"
                            item-title="title"
                            item-value="value"
                            prepend-inner-icon="mdi-flag"
                            hide-details
                            clearable
                        >
                            <template v-slot:item="{ props, item }">
                                <v-list-item v-bind="props">
                                    <template
                                        v-slot:prepend
                                        v-if="item.raw.icon"
                                    >
                                        <v-icon
                                            :color="item.raw.color"
                                            size="small"
                                            >{{ item.raw.icon }}</v-icon
                                        >
                                    </template>
                                </v-list-item>
                            </template>
                        </v-select>
                    </v-col>
                    <v-col cols="12" md="4" class="text-md-right">
                        <v-btn
                            v-if="status || severity"
                            variant="text"
                            @click="
                                status = null;
                                severity = null;
                                applyFilters();
                            "
                        >
                            <v-icon start>mdi-close</v-icon>
                            Clear Filters
                        </v-btn>
                    </v-col>
                </v-row>
            </v-card-text>
        </v-card>

        <!-- Empty State -->
        <v-card v-if="!incidents?.data?.length" class="text-center pa-12">
            <v-icon size="80" color="success" class="mb-4"
                >mdi-check-circle-outline</v-icon
            >
            <h2 class="text-h5 font-weight-medium mb-2">
                {{ status ? "No Matching Incidents" : "No Incidents" }}
            </h2>
            <p
                class="text-body-2 text-medium-emphasis mb-6 mx-auto"
                style="max-width: 400px"
            >
                {{
                    status
                        ? "No incidents match your current filters."
                        : "Great news! There are no incidents to display."
                }}
            </p>
            <v-btn
                v-if="status || severity"
                variant="tonal"
                @click="
                    status = null;
                    severity = null;
                    applyFilters();
                "
            >
                Clear Filters
            </v-btn>
        </v-card>

        <!-- Incidents List -->
        <v-card v-else>
            <v-list lines="two" class="pa-2">
                <template
                    v-for="(incident, index) in incidents.data"
                    :key="incident.id"
                >
                    <v-list-item
                        rounded="lg"
                        class="mb-1"
                        :class="{
                            'bg-surface-variant': selected.includes(
                                incident.id,
                            ),
                        }"
                    >
                        <template v-slot:prepend>
                            <v-checkbox
                                :model-value="selected.includes(incident.id)"
                                @update:model-value="
                                    (val) => {
                                        if (val) selected.push(incident.id);
                                        else
                                            selected = selected.filter(
                                                (id) => id !== incident.id,
                                            );
                                    }
                                "
                                hide-details
                                density="compact"
                                class="mr-2"
                            />
                            <v-avatar
                                :color="getSeverityColor(incident.severity)"
                                size="48"
                                variant="tonal"
                            >
                                <v-icon size="24">{{
                                    getSeverityIcon(incident.severity)
                                }}</v-icon>
                            </v-avatar>
                        </template>

                        <v-list-item-title
                            class="font-weight-medium d-flex align-center gap-2"
                        >
                            {{ incident.message }}
                            <v-chip
                                :color="getStatusColor(incident.status)"
                                size="x-small"
                                variant="flat"
                            >
                                <v-icon start size="10">{{
                                    getStatusIcon(incident.status)
                                }}</v-icon>
                                {{ incident.status }}
                            </v-chip>
                        </v-list-item-title>

                        <v-list-item-subtitle class="d-flex align-center gap-3">
                            <a
                                :href="
                                    route('devices.show', incident.device.id)
                                "
                                class="text-decoration-none text-primary"
                                @click.stop
                            >
                                <v-icon size="12" class="mr-1"
                                    >mdi-server</v-icon
                                >
                                {{ incident.device.name }}
                            </a>
                            <span class="text-medium-emphasis">
                                <v-icon size="12" class="mr-1"
                                    >mdi-clock-outline</v-icon
                                >
                                {{
                                    $moment(incident.triggered_at).format(
                                        "MMM D, YYYY h:mm A",
                                    )
                                }}
                            </span>
                        </v-list-item-subtitle>

                        <template v-slot:append>
                            <div class="d-flex align-center gap-1">
                                <v-chip
                                    :color="getSeverityColor(incident.severity)"
                                    size="small"
                                    class="severity-badge mr-2"
                                >
                                    {{ incident.severity }}
                                </v-chip>

                                <v-btn
                                    v-if="incident.status === 'open'"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    color="warning"
                                    @click.stop="acknowledge(incident)"
                                >
                                    <v-icon size="18">mdi-eye</v-icon>
                                    <v-tooltip activator="parent" location="top"
                                        >Acknowledge</v-tooltip
                                    >
                                </v-btn>
                                <v-btn
                                    v-if="incident.status !== 'resolved'"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    color="success"
                                    @click.stop="resolve(incident)"
                                >
                                    <v-icon size="18">mdi-check</v-icon>
                                    <v-tooltip activator="parent" location="top"
                                        >Resolve</v-tooltip
                                    >
                                </v-btn>
                                <v-btn
                                    icon
                                    size="small"
                                    variant="text"
                                    @click.stop="
                                        router.visit(
                                            route(
                                                'incidents.show',
                                                incident.id,
                                            ),
                                        )
                                    "
                                >
                                    <v-icon size="18">mdi-open-in-new</v-icon>
                                    <v-tooltip activator="parent" location="top"
                                        >View Details</v-tooltip
                                    >
                                </v-btn>
                            </div>
                        </template>
                    </v-list-item>
                    <v-divider
                        v-if="index < incidents.data.length - 1"
                        class="mx-4"
                    />
                </template>
            </v-list>

            <!-- Pagination -->
            <v-divider v-if="incidents.last_page > 1" />
            <v-card-actions
                v-if="incidents.last_page > 1"
                class="justify-center py-4"
            >
                <v-pagination
                    :length="incidents.last_page"
                    :model-value="incidents.current_page"
                    @update:model-value="
                        (page) =>
                            router.get(
                                incidents.path,
                                { page, ...filters },
                                { preserveState: true },
                            )
                    "
                    rounded
                    size="small"
                />
            </v-card-actions>
        </v-card>
    </AppLayout>
</template>

<style scoped>
.cursor-pointer {
    cursor: pointer;
}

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

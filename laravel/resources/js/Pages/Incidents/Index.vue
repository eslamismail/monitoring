<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import PageHeader from "@/Components/PageHeader.vue";
import EmptyState from "@/Components/EmptyState.vue";
import FilterBar from "@/Components/FilterBar.vue";
import StatCard from "@/Components/StatCard.vue";
import { useDeviceStatus } from "@/composables/useDeviceStatus";
import moment from "moment";

const props = defineProps({
    incidents: Object,
    filters: Object,
    stats: Object,
});

const {
    getSeverityColor,
    getSeverityIcon,
    getIncidentStatusColor,
    getIncidentStatusIcon,
} = useDeviceStatus();

const filterStatus = ref(props.filters?.status || null);
const filterSeverity = ref(props.filters?.severity || null);
const loading = ref(false);
const selected = ref([]);

const statusOptions = [
    { title: "All Statuses", value: null },
    { title: "Open", value: "open" },
    { title: "Acknowledged", value: "acknowledged" },
    { title: "Resolved", value: "resolved" },
];

const severityOptions = [
    { title: "All Severities", value: null },
    { title: "Critical", value: "critical" },
    { title: "Warning", value: "warning" },
    { title: "Info", value: "info" },
];

const applyFilters = () => {
    loading.value = true;
    router.get(
        route("incidents.index"),
        {
            status: filterStatus.value || undefined,
            severity: filterSeverity.value || undefined,
        },
        {
            preserveState: true,
            onFinish: () => (loading.value = false),
        },
    );
};

watch([filterStatus, filterSeverity], applyFilters);

const acknowledgeIncident = (incident) => {
    router.put(
        route("incidents.acknowledge", incident.id),
        {},
        { preserveState: true },
    );
};

const resolveIncident = (incident) => {
    router.put(
        route("incidents.resolve", incident.id),
        {},
        { preserveState: true },
    );
};

const bulkAcknowledge = () => {
    router.put(
        route("incidents.bulk-acknowledge"),
        { ids: selected.value },
        {
            preserveState: true,
            onSuccess: () => (selected.value = []),
        },
    );
};

const bulkResolve = () => {
    router.put(
        route("incidents.bulk-resolve"),
        { ids: selected.value },
        {
            preserveState: true,
            onSuccess: () => (selected.value = []),
        },
    );
};

const onPageChange = (page) => {
    router.get(
        route("incidents.index"),
        {
            page,
            status: filterStatus.value || undefined,
            severity: filterSeverity.value || undefined,
        },
        { preserveState: true },
    );
};
</script>

<template>
    <Head title="Incidents" />

    <AppLayout>
        <!-- Page Header -->
        <PageHeader
            title="Incidents"
            subtitle="Track and manage alerts triggered by your monitoring rules"
        >
            <template #actions>
                <v-btn
                    v-if="selected.length > 0"
                    variant="tonal"
                    size="small"
                    color="warning"
                    prepend-icon="mdi-eye"
                    @click="bulkAcknowledge"
                    class="mr-2"
                >
                    Acknowledge ({{ selected.length }})
                </v-btn>
                <v-btn
                    v-if="selected.length > 0"
                    variant="tonal"
                    size="small"
                    color="success"
                    prepend-icon="mdi-check"
                    @click="bulkResolve"
                >
                    Resolve ({{ selected.length }})
                </v-btn>
            </template>
        </PageHeader>

        <!-- Stats Summary -->
        <v-row class="mb-4">
            <v-col cols="6" sm="4">
                <StatCard
                    :value="stats?.open || 0"
                    label="Open"
                    color="error"
                    clickable
                    @click="filterStatus = 'open'"
                />
            </v-col>
            <v-col cols="6" sm="4">
                <StatCard
                    :value="stats?.acknowledged || 0"
                    label="Acknowledged"
                    color="warning"
                    clickable
                    @click="filterStatus = 'acknowledged'"
                />
            </v-col>
            <v-col cols="12" sm="4">
                <StatCard
                    :value="stats?.resolved || 0"
                    label="Resolved"
                    color="success"
                    clickable
                    @click="filterStatus = 'resolved'"
                />
            </v-col>
        </v-row>

        <!-- Filters -->
        <FilterBar>
            <v-col cols="12" sm="6">
                <v-select
                    v-model="filterStatus"
                    label="Filter by Status"
                    :items="statusOptions"
                    item-title="title"
                    item-value="value"
                    hide-details
                    clearable
                />
            </v-col>
            <v-col cols="12" sm="6">
                <v-select
                    v-model="filterSeverity"
                    label="Filter by Severity"
                    :items="severityOptions"
                    item-title="title"
                    item-value="value"
                    hide-details
                    clearable
                />
            </v-col>
        </FilterBar>

        <!-- Empty State -->
        <EmptyState
            v-if="!incidents?.data?.length"
            icon="mdi-check-circle-outline"
            icon-color="success"
            title="No Incidents Found"
            :subtitle="
                filterStatus || filterSeverity
                    ? 'No incidents match your current filters.'
                    : 'All systems are operating normally. No incidents have been triggered.'
            "
        >
            <template #action>
                <v-btn
                    v-if="filterStatus || filterSeverity"
                    variant="tonal"
                    @click="
                        filterStatus = null;
                        filterSeverity = null;
                    "
                >
                    Clear Filters
                </v-btn>
            </template>
        </EmptyState>

        <!-- Incidents Table -->
        <v-card v-else>
            <v-table hover>
                <thead>
                    <tr>
                        <th style="width: 40px">
                            <v-checkbox
                                :model-value="
                                    selected.length === incidents.data.length &&
                                    incidents.data.length > 0
                                "
                                :indeterminate="
                                    selected.length > 0 &&
                                    selected.length < incidents.data.length
                                "
                                @click="
                                    selected =
                                        selected.length ===
                                        incidents.data.length
                                            ? []
                                            : incidents.data.map((i) => i.id)
                                "
                                hide-details
                                density="compact"
                            />
                        </th>
                        <th>Severity</th>
                        <th>Device</th>
                        <th class="d-none d-md-table-cell">Message</th>
                        <th>Status</th>
                        <th class="d-none d-lg-table-cell">Triggered</th>
                        <th class="text-end">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="incident in incidents.data"
                        :key="incident.id"
                        class="cursor-pointer"
                        @click="
                            router.visit(route('incidents.show', incident.id))
                        "
                    >
                        <td @click.stop>
                            <v-checkbox
                                v-model="selected"
                                :value="incident.id"
                                hide-details
                                density="compact"
                            />
                        </td>
                        <td>
                            <v-chip
                                :color="getSeverityColor(incident.severity)"
                                size="small"
                                variant="flat"
                            >
                                <v-icon start size="14">{{
                                    getSeverityIcon(incident.severity)
                                }}</v-icon>
                                {{ incident.severity }}
                            </v-chip>
                        </td>
                        <td>
                            <div class="font-weight-medium">
                                {{ incident.device_name }}
                            </div>
                        </td>
                        <td class="d-none d-md-table-cell">
                            <span class="text-body-2">{{
                                incident.message
                            }}</span>
                        </td>
                        <td>
                            <v-chip
                                :color="getIncidentStatusColor(incident.status)"
                                size="small"
                                variant="tonal"
                            >
                                <v-icon start size="14">{{
                                    getIncidentStatusIcon(incident.status)
                                }}</v-icon>
                                {{ incident.status }}
                            </v-chip>
                        </td>
                        <td class="d-none d-lg-table-cell">
                            <span class="text-caption text-medium-emphasis">
                                {{ moment(incident.triggered_at).fromNow() }}
                            </span>
                        </td>
                        <td class="text-end" @click.stop>
                            <v-btn
                                v-if="incident.status === 'open'"
                                icon
                                size="small"
                                variant="text"
                                color="warning"
                                @click="acknowledgeIncident(incident)"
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
                                variant="text"
                                color="success"
                                @click="resolveIncident(incident)"
                            >
                                <v-icon size="18">mdi-check</v-icon>
                                <v-tooltip activator="parent" location="top"
                                    >Resolve</v-tooltip
                                >
                            </v-btn>
                        </td>
                    </tr>
                </tbody>
            </v-table>

            <v-divider v-if="incidents.last_page > 1" />
            <v-card-actions
                v-if="incidents.last_page > 1"
                class="justify-center py-4"
            >
                <v-pagination
                    :length="incidents.last_page"
                    :model-value="incidents.current_page"
                    @update:model-value="onPageChange"
                    rounded
                    size="small"
                />
            </v-card-actions>
        </v-card>
    </AppLayout>
</template>

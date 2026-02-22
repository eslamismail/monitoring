<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import PageHeader from "@/Components/PageHeader.vue";
import EmptyState from "@/Components/EmptyState.vue";
import FilterBar from "@/Components/FilterBar.vue";
import ConfirmDialog from "@/Components/ConfirmDialog.vue";
import { useDeviceStatus } from "@/composables/useDeviceStatus";
import { useFormatters } from "@/composables/useFormatters";
import moment from "moment";

const props = defineProps({
    alerts: Array,
    devices: Array,
    filters: Object,
});

const { getSeverityColor, getSeverityIcon } = useDeviceStatus();
const { getOperatorLabel } = useFormatters();

const filterDevice = ref(props.filters?.device || null);
const filterSeverity = ref(props.filters?.severity || null);
const loading = ref(false);

// Delete confirmation
const deleteDialog = ref(false);
const alertToDelete = ref(null);

const severityOptions = [
    { title: "All Severities", value: null },
    { title: "Critical", value: "critical" },
    { title: "Warning", value: "warning" },
    { title: "Info", value: "info" },
];

const applyFilters = () => {
    loading.value = true;
    router.get(
        route("alerts.index"),
        {
            device: filterDevice.value || undefined,
            severity: filterSeverity.value || undefined,
        },
        {
            preserveState: true,
            onFinish: () => (loading.value = false),
        },
    );
};

watch([filterDevice, filterSeverity], applyFilters);

const toggleAlert = (alert) => {
    router.put(
        route("alerts.toggle", alert.id),
        { is_active: !alert.is_active },
        { preserveState: true },
    );
};

const confirmDeleteAlert = (alert) => {
    alertToDelete.value = alert;
    deleteDialog.value = true;
};

const deleteAlert = () => {
    if (alertToDelete.value) {
        router.delete(route("alerts.destroy", alertToDelete.value.id), {
            onSuccess: () => {
                deleteDialog.value = false;
                alertToDelete.value = null;
            },
        });
    }
};

const filteredAlerts = computed(() => props.alerts || []);
</script>

<template>
    <Head title="Alerts" />

    <AppLayout>
        <!-- Page Header -->
        <PageHeader
            title="Alerts"
            subtitle="Configure automated monitoring thresholds and notifications"
        >
            <template #actions>
                <v-chip variant="tonal" size="small" color="primary">
                    {{ filteredAlerts.length }} alerts
                </v-chip>
                <v-btn
                    color="primary"
                    prepend-icon="mdi-plus"
                    @click="router.visit(route('alerts.create'))"
                    elevation="0"
                >
                    Create Alert
                </v-btn>
            </template>
        </PageHeader>

        <!-- Filters -->
        <FilterBar>
            <v-col cols="12" sm="6">
                <v-select
                    v-model="filterDevice"
                    label="Filter by Device"
                    :items="[
                        { name: 'All Devices', id: null },
                        ...(devices || []),
                    ]"
                    item-title="name"
                    item-value="id"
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
            v-if="filteredAlerts.length === 0"
            icon="mdi-bell-off-outline"
            title="No Alerts Configured"
            subtitle="Create your first alert to be notified when metrics exceed your defined thresholds."
        >
            <template #action>
                <v-btn
                    color="primary"
                    size="large"
                    prepend-icon="mdi-plus"
                    @click="router.visit(route('alerts.create'))"
                >
                    Create Alert
                </v-btn>
            </template>
        </EmptyState>

        <!-- Alert Cards -->
        <v-row v-else>
            <v-col
                v-for="alert in filteredAlerts"
                :key="alert.id"
                cols="12"
                sm="6"
                lg="4"
            >
                <v-card
                    class="h-100 hover-lift"
                    :class="{ 'opacity-60': !alert.is_active }"
                >
                    <v-card-text class="pa-5">
                        <div class="d-flex align-start mb-3">
                            <v-avatar
                                :color="getSeverityColor(alert.severity)"
                                size="44"
                                variant="tonal"
                                rounded="lg"
                                class="mr-3"
                            >
                                <v-icon size="24">{{
                                    getSeverityIcon(alert.severity)
                                }}</v-icon>
                            </v-avatar>
                            <div class="flex-grow-1 overflow-hidden">
                                <h3
                                    class="text-body-1 font-weight-bold text-truncate"
                                >
                                    {{ alert.name }}
                                </h3>
                                <div class="text-caption text-medium-emphasis">
                                    {{ alert.device?.name || "All Devices" }}
                                </div>
                            </div>
                            <v-switch
                                :model-value="alert.is_active"
                                @click.stop="toggleAlert(alert)"
                                color="success"
                                hide-details
                                density="compact"
                            />
                        </div>

                        <v-chip
                            :color="getSeverityColor(alert.severity)"
                            size="small"
                            class="mr-2 mb-2"
                        >
                            {{ alert.severity }}
                        </v-chip>
                        <v-chip size="small" class="mb-2" variant="outlined">
                            {{ alert.metric_type }}
                            {{ getOperatorLabel(alert.operator) }}
                            {{ alert.threshold
                            }}{{ alert.metric_type === "uptime" ? "s" : "%" }}
                        </v-chip>

                        <p
                            v-if="alert.description"
                            class="text-caption text-medium-emphasis mt-3 mb-0"
                        >
                            {{ alert.description }}
                        </p>
                    </v-card-text>

                    <v-divider />

                    <v-card-actions class="px-5 py-3">
                        <v-btn
                            size="small"
                            variant="text"
                            @click="
                                router.visit(route('alerts.edit', alert.id))
                            "
                            prepend-icon="mdi-pencil"
                        >
                            Edit
                        </v-btn>
                        <v-spacer />
                        <v-btn
                            size="small"
                            variant="text"
                            color="error"
                            @click="confirmDeleteAlert(alert)"
                            icon
                        >
                            <v-icon>mdi-delete</v-icon>
                            <v-tooltip activator="parent" location="top"
                                >Delete</v-tooltip
                            >
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-col>
        </v-row>

        <!-- Delete Confirmation Dialog -->
        <ConfirmDialog
            v-model="deleteDialog"
            title="Delete Alert?"
            :message="`Are you sure you want to delete the alert &quot;${alertToDelete?.name}&quot;? This cannot be undone.`"
            confirm-text="Delete"
            confirm-color="error"
            @confirm="deleteAlert"
        />
    </AppLayout>
</template>

<script setup>
import { ref, watch, computed } from "vue";
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";
import moment from "moment";

const props = defineProps({
    devices: Object,
    groups: Array,
    filters: Object,
});

const search = ref(props.filters?.search || "");
const status = ref(props.filters?.status || null);
const group = ref(props.filters?.group || null);
const viewMode = ref("table");
const loading = ref(false);

const applyFilters = () => {
    loading.value = true;
    router.get(
        route("devices.index"),
        {
            search: search.value || undefined,
            status: status.value || undefined,
            group: group.value || undefined,
        },
        {
            preserveState: true,
            onFinish: () => (loading.value = false),
        },
    );
};

watch([status, group], applyFilters);

const statusOptions = [
    { title: "All Status", value: null },
    {
        title: "Online",
        value: "online",
        icon: "mdi-check-circle",
        color: "success",
    },
    {
        title: "Offline",
        value: "offline",
        icon: "mdi-power-off",
        color: "grey",
    },
    { title: "Warning", value: "warning", icon: "mdi-alert", color: "warning" },
    {
        title: "Critical",
        value: "critical",
        icon: "mdi-alert-octagon",
        color: "error",
    },
];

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

const deleteDevice = (device) => {
    if (
        confirm(
            `Are you sure you want to delete "${device.name}"? This action cannot be undone.`,
        )
    ) {
        router.delete(route("devices.destroy", device.id));
    }
};

const totalDevices = computed(
    () => props.devices?.total || props.devices?.data?.length || 0,
);
</script>

<template>
    <Head title="Devices" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex flex-wrap align-center justify-space-between mb-6">
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Devices</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Manage and monitor your SNMP-enabled devices
                </p>
            </div>
            <div class="d-flex align-center gap-2 mt-3 mt-md-0">
                <v-btn-toggle
                    v-model="viewMode"
                    mandatory
                    variant="outlined"
                    divided
                    density="comfortable"
                >
                    <v-btn value="table" size="small">
                        <v-icon>mdi-format-list-bulleted</v-icon>
                    </v-btn>
                    <v-btn value="grid" size="small">
                        <v-icon>mdi-view-grid</v-icon>
                    </v-btn>
                </v-btn-toggle>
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

        <!-- Stats Summary -->
        <v-row class="mb-4">
            <v-col cols="6" sm="3">
                <v-card
                    variant="tonal"
                    color="primary"
                    class="text-center pa-3"
                >
                    <div class="text-h5 font-weight-bold">
                        {{ totalDevices }}
                    </div>
                    <div class="text-caption">Total</div>
                </v-card>
            </v-col>
            <v-col cols="6" sm="3">
                <v-card
                    variant="tonal"
                    color="success"
                    class="text-center pa-3"
                >
                    <div class="text-h5 font-weight-bold">
                        {{
                            devices?.data?.filter((d) => d.status === "online")
                                .length || 0
                        }}
                    </div>
                    <div class="text-caption">Online</div>
                </v-card>
            </v-col>
            <v-col cols="6" sm="3">
                <v-card
                    variant="tonal"
                    color="warning"
                    class="text-center pa-3"
                >
                    <div class="text-h5 font-weight-bold">
                        {{
                            devices?.data?.filter((d) => d.status === "warning")
                                .length || 0
                        }}
                    </div>
                    <div class="text-caption">Warning</div>
                </v-card>
            </v-col>
            <v-col cols="6" sm="3">
                <v-card variant="tonal" color="error" class="text-center pa-3">
                    <div class="text-h5 font-weight-bold">
                        {{
                            devices?.data?.filter((d) =>
                                ["critical", "offline"].includes(d.status),
                            ).length || 0
                        }}
                    </div>
                    <div class="text-caption">Issues</div>
                </v-card>
            </v-col>
        </v-row>

        <!-- Filters -->
        <v-card class="mb-6">
            <v-card-text class="pa-4">
                <v-row align="center">
                    <v-col cols="12" md="5">
                        <v-text-field
                            v-model="search"
                            label="Search devices..."
                            prepend-inner-icon="mdi-magnify"
                            clearable
                            hide-details
                            @keyup.enter="applyFilters"
                            @click:clear="
                                search = '';
                                applyFilters();
                            "
                        />
                    </v-col>
                    <v-col cols="12" sm="6" md="3">
                        <v-select
                            v-model="status"
                            label="Status"
                            :items="statusOptions"
                            item-title="title"
                            item-value="value"
                            hide-details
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
                    <v-col cols="12" sm="6" md="3">
                        <v-select
                            v-model="group"
                            label="Group"
                            :items="[
                                { name: 'All Groups', id: null },
                                ...(groups || []),
                            ]"
                            item-title="name"
                            item-value="id"
                            hide-details
                        />
                    </v-col>
                    <v-col cols="12" md="1" class="d-flex justify-end">
                        <v-btn
                            variant="tonal"
                            :loading="loading"
                            @click="applyFilters"
                            icon
                        >
                            <v-icon>mdi-magnify</v-icon>
                        </v-btn>
                    </v-col>
                </v-row>
            </v-card-text>
        </v-card>

        <!-- Empty State -->
        <v-card v-if="!devices?.data?.length" class="text-center pa-12">
            <v-icon size="80" color="primary" class="mb-4"
                >mdi-server-plus</v-icon
            >
            <h2 class="text-h5 font-weight-medium mb-2">No Devices Found</h2>
            <p
                class="text-body-2 text-medium-emphasis mb-6 mx-auto"
                style="max-width: 400px"
            >
                {{
                    search || status
                        ? "No devices match your search criteria."
                        : "Add your first SNMP device to start monitoring your infrastructure."
                }}
            </p>
            <v-btn
                v-if="!search && !status"
                color="primary"
                size="large"
                prepend-icon="mdi-plus"
                @click="router.visit(route('devices.create'))"
            >
                Add Your First Device
            </v-btn>
            <v-btn
                v-else
                variant="tonal"
                @click="
                    search = '';
                    status = null;
                    group = null;
                    applyFilters();
                "
            >
                Clear Filters
            </v-btn>
        </v-card>

        <!-- Table View -->
        <v-card v-else-if="viewMode === 'table'">
            <v-table hover>
                <thead>
                    <tr>
                        <th style="width: 50px">Status</th>
                        <th>Device</th>
                        <th class="d-none d-md-table-cell">IP Address</th>
                        <th class="d-none d-lg-table-cell">Group</th>
                        <th class="text-center d-none d-sm-table-cell">
                            Alerts
                        </th>
                        <th class="d-none d-lg-table-cell">Last Polled</th>
                        <th class="text-end">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="device in devices.data"
                        :key="device.id"
                        class="cursor-pointer"
                        @click="router.visit(route('devices.show', device.id))"
                    >
                        <td>
                            <div class="d-flex align-center">
                                <span
                                    :class="['status-dot', device.status]"
                                ></span>
                            </div>
                        </td>
                        <td>
                            <div class="d-flex align-center py-2">
                                <v-avatar
                                    :color="getStatusColor(device.status)"
                                    size="40"
                                    variant="tonal"
                                    class="mr-3"
                                >
                                    <v-icon size="20">mdi-server</v-icon>
                                </v-avatar>
                                <div>
                                    <div class="font-weight-medium">
                                        {{ device.name }}
                                    </div>
                                    <div
                                        class="text-caption text-medium-emphasis d-md-none"
                                    >
                                        {{ device.ip_address }}
                                    </div>
                                </div>
                            </div>
                        </td>
                        <td class="d-none d-md-table-cell">
                            <code class="text-body-2">{{
                                device.ip_address
                            }}</code>
                        </td>
                        <td class="d-none d-lg-table-cell">
                            <v-chip
                                v-if="device.group"
                                size="small"
                                variant="tonal"
                            >
                                {{ device.group.name }}
                            </v-chip>
                            <span v-else class="text-medium-emphasis">—</span>
                        </td>
                        <td class="text-center d-none d-sm-table-cell">
                            <v-chip
                                v-if="device.active_alerts_count > 0"
                                color="warning"
                                size="small"
                            >
                                {{ device.active_alerts_count }}
                            </v-chip>
                            <span v-else class="text-medium-emphasis">0</span>
                        </td>
                        <td class="d-none d-lg-table-cell">
                            <span class="text-caption text-medium-emphasis">
                                {{
                                    device.last_polled_at
                                        ? moment(
                                              device.last_polled_at,
                                          ).fromNow()
                                        : "Never"
                                }}
                            </span>
                        </td>
                        <td class="text-end" @click.stop>
                            <v-btn
                                icon
                                size="small"
                                variant="text"
                                @click="
                                    router.visit(
                                        route('devices.show', device.id),
                                    )
                                "
                            >
                                <v-icon size="18">mdi-eye</v-icon>
                                <v-tooltip activator="parent" location="top"
                                    >View</v-tooltip
                                >
                            </v-btn>
                            <v-btn
                                icon
                                size="small"
                                variant="text"
                                @click="
                                    router.visit(
                                        route('devices.edit', device.id),
                                    )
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
                                @click="deleteDevice(device)"
                            >
                                <v-icon size="18">mdi-delete</v-icon>
                                <v-tooltip activator="parent" location="top"
                                    >Delete</v-tooltip
                                >
                            </v-btn>
                        </td>
                    </tr>
                </tbody>
            </v-table>

            <!-- Pagination -->
            <v-divider v-if="devices.last_page > 1" />
            <v-card-actions
                v-if="devices.last_page > 1"
                class="justify-center py-4"
            >
                <v-pagination
                    :length="devices.last_page"
                    :model-value="devices.current_page"
                    @update:model-value="
                        (page) =>
                            router.get(
                                devices.path,
                                { page, ...filters },
                                { preserveState: true },
                            )
                    "
                    rounded
                    size="small"
                />
            </v-card-actions>
        </v-card>

        <!-- Grid View -->
        <v-row v-else>
            <v-col
                v-for="device in devices.data"
                :key="device.id"
                cols="12"
                sm="6"
                md="4"
                lg="3"
            >
                <v-card
                    class="h-100 hover-lift cursor-pointer"
                    @click="router.visit(route('devices.show', device.id))"
                >
                    <v-card-text class="pa-4">
                        <div class="d-flex align-center mb-3">
                            <v-avatar
                                :color="getStatusColor(device.status)"
                                size="48"
                                variant="tonal"
                            >
                                <v-icon size="24">mdi-server</v-icon>
                            </v-avatar>
                            <v-spacer />
                            <v-chip
                                :color="getStatusColor(device.status)"
                                size="small"
                                variant="flat"
                            >
                                <v-icon start size="12">{{
                                    getStatusIcon(device.status)
                                }}</v-icon>
                                {{ device.status }}
                            </v-chip>
                        </div>
                        <h3
                            class="text-body-1 font-weight-bold mb-1 text-truncate"
                        >
                            {{ device.name }}
                        </h3>
                        <p class="text-caption text-medium-emphasis mb-0">
                            {{ device.ip_address }}
                        </p>
                        <v-divider class="my-3" />
                        <div class="d-flex justify-space-between text-caption">
                            <span class="text-medium-emphasis">
                                <v-icon size="12" class="mr-1"
                                    >mdi-clock-outline</v-icon
                                >
                                {{
                                    device.last_polled_at
                                        ? moment(
                                              device.last_polled_at,
                                          ).fromNow()
                                        : "Never"
                                }}
                            </span>
                            <span
                                v-if="device.active_alerts_count > 0"
                                class="text-warning"
                            >
                                <v-icon size="12" class="mr-1"
                                    >mdi-alert</v-icon
                                >
                                {{ device.active_alerts_count }} alerts
                            </span>
                        </div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.cursor-pointer {
    cursor: pointer;
}

tr:hover .status-dot {
    transform: scale(1.2);
}

.status-dot {
    transition: transform 0.2s ease;
}
</style>

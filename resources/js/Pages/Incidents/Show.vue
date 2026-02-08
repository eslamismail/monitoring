<script setup>
import { Head, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    incident: Object,
});

const getSeverityColor = (severity) => {
    const colors = {
        critical: "error",
        warning: "warning",
        info: "info",
    };
    return colors[severity] || "grey";
};

const getStatusColor = (status) => {
    const colors = {
        open: "error",
        acknowledged: "warning",
        resolved: "success",
    };
    return colors[status] || "grey";
};

const formatDate = (date) => {
    if (!date) return "N/A";
    return new Date(date).toLocaleString();
};

const acknowledge = () => {
    router.post(route("incidents.acknowledge", props.incident.id));
};

const resolve = () => {
    router.post(route("incidents.resolve", props.incident.id));
};
</script>

<template>
    <Head :title="`Incident #${incident.id}`" />

    <AppLayout>
        <v-container fluid class="py-6">
            <!-- Header -->
            <div class="d-flex align-center mb-6">
                <v-btn
                    icon
                    variant="text"
                    @click="router.visit(route('incidents.index'))"
                    class="mr-3"
                    style="cursor: pointer"
                >
                    <v-icon>mdi-arrow-left</v-icon>
                </v-btn>
                <div>
                    <h1 class="text-h4 font-weight-bold">
                        Incident #{{ incident.id }}
                    </h1>
                    <p class="text-medium-emphasis mb-0">
                        {{ incident.message }}
                    </p>
                </div>
                <v-spacer />
                <v-chip
                    :color="getStatusColor(incident.status)"
                    class="text-uppercase font-weight-medium mr-2"
                >
                    {{ incident.status }}
                </v-chip>
                <v-chip
                    :color="getSeverityColor(incident.severity)"
                    class="text-uppercase font-weight-medium"
                >
                    {{ incident.severity }}
                </v-chip>
            </div>

            <v-row>
                <!-- Main Info -->
                <v-col cols="12" md="8">
                    <v-card class="mb-4" rounded="xl">
                        <v-card-title class="d-flex align-center">
                            <v-icon start>mdi-alert-circle-outline</v-icon>
                            Incident Details
                        </v-card-title>
                        <v-card-text>
                            <v-list>
                                <v-list-item rounded="lg">
                                    <template v-slot:prepend>
                                        <v-icon color="primary"
                                            >mdi-message-text</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Message</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{ incident.message }}
                                    </v-list-item-title>
                                </v-list-item>

                                <v-list-item rounded="lg">
                                    <template v-slot:prepend>
                                        <v-icon color="primary"
                                            >mdi-clock-outline</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Triggered At</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{ formatDate(incident.triggered_at) }}
                                    </v-list-item-title>
                                </v-list-item>

                                <v-list-item
                                    v-if="incident.acknowledged_at"
                                    rounded="lg"
                                >
                                    <template v-slot:prepend>
                                        <v-icon color="warning"
                                            >mdi-check</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Acknowledged At</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{
                                            formatDate(incident.acknowledged_at)
                                        }}
                                        <span
                                            v-if="incident.acknowledged_by_user"
                                            class="text-medium-emphasis"
                                        >
                                            by
                                            {{
                                                incident.acknowledged_by_user
                                                    .name
                                            }}
                                        </span>
                                    </v-list-item-title>
                                </v-list-item>

                                <v-list-item
                                    v-if="incident.resolved_at"
                                    rounded="lg"
                                >
                                    <template v-slot:prepend>
                                        <v-icon color="success"
                                            >mdi-check-all</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Resolved At</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{ formatDate(incident.resolved_at) }}
                                    </v-list-item-title>
                                </v-list-item>

                                <v-list-item
                                    v-if="incident.triggered_value"
                                    rounded="lg"
                                >
                                    <template v-slot:prepend>
                                        <v-icon color="primary"
                                            >mdi-chart-line</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Triggered Value</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{ incident.triggered_value }}
                                    </v-list-item-title>
                                </v-list-item>

                                <v-list-item v-if="incident.notes" rounded="lg">
                                    <template v-slot:prepend>
                                        <v-icon color="primary"
                                            >mdi-note-text</v-icon
                                        >
                                    </template>
                                    <v-list-item-subtitle
                                        >Notes</v-list-item-subtitle
                                    >
                                    <v-list-item-title class="font-weight-bold">
                                        {{ incident.notes }}
                                    </v-list-item-title>
                                </v-list-item>
                            </v-list>
                        </v-card-text>
                    </v-card>
                </v-col>

                <!-- Sidebar -->
                <v-col cols="12" md="4">
                    <!-- Related Device -->
                    <v-card class="mb-4" rounded="xl" v-if="incident.device">
                        <v-card-title class="d-flex align-center">
                            <v-icon start>mdi-server</v-icon>
                            Related Device
                        </v-card-title>
                        <v-card-text>
                            <v-list>
                                <v-list-item
                                    rounded="lg"
                                    @click="
                                        router.visit(
                                            route(
                                                'devices.show',
                                                incident.device.id,
                                            ),
                                        )
                                    "
                                    style="cursor: pointer"
                                >
                                    <template v-slot:prepend>
                                        <v-avatar color="primary" size="40">
                                            <v-icon>mdi-server</v-icon>
                                        </v-avatar>
                                    </template>
                                    <v-list-item-title class="font-weight-bold">
                                        {{ incident.device.name }}
                                    </v-list-item-title>
                                    <v-list-item-subtitle>
                                        {{ incident.device.ip_address }}
                                    </v-list-item-subtitle>
                                </v-list-item>
                            </v-list>
                        </v-card-text>
                    </v-card>

                    <!-- Related Alert -->
                    <v-card class="mb-4" rounded="xl" v-if="incident.alert">
                        <v-card-title class="d-flex align-center">
                            <v-icon start>mdi-bell</v-icon>
                            Related Alert
                        </v-card-title>
                        <v-card-text>
                            <v-list>
                                <v-list-item rounded="lg">
                                    <template v-slot:prepend>
                                        <v-avatar color="warning" size="40">
                                            <v-icon>mdi-bell-ring</v-icon>
                                        </v-avatar>
                                    </template>
                                    <v-list-item-title class="font-weight-bold">
                                        {{ incident.alert.name }}
                                    </v-list-item-title>
                                    <v-list-item-subtitle>
                                        {{ incident.alert.metric_type }} -
                                        {{ incident.alert.condition }}
                                        {{ incident.alert.threshold }}
                                    </v-list-item-subtitle>
                                </v-list-item>
                            </v-list>
                        </v-card-text>
                    </v-card>

                    <!-- Actions -->
                    <v-card rounded="xl">
                        <v-card-title class="d-flex align-center">
                            <v-icon start>mdi-cog</v-icon>
                            Actions
                        </v-card-title>
                        <v-card-text>
                            <v-btn
                                v-if="incident.status === 'open'"
                                block
                                color="warning"
                                variant="tonal"
                                class="mb-2"
                                @click="acknowledge"
                            >
                                <v-icon start>mdi-check</v-icon>
                                Acknowledge
                            </v-btn>
                            <v-btn
                                v-if="incident.status !== 'resolved'"
                                block
                                color="success"
                                variant="tonal"
                                @click="resolve"
                            >
                                <v-icon start>mdi-check-all</v-icon>
                                Resolve
                            </v-btn>
                            <v-btn
                                v-if="incident.status === 'resolved'"
                                block
                                color="grey"
                                variant="tonal"
                                disabled
                            >
                                <v-icon start>mdi-check-circle</v-icon>
                                Already Resolved
                            </v-btn>
                        </v-card-text>
                    </v-card>
                </v-col>
            </v-row>
        </v-container>
    </AppLayout>
</template>

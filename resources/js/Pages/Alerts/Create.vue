<script setup>
import { ref, computed } from "vue";
import { Head, useForm, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    devices: Array,
    device: Object,
});

const form = useForm({
    name: "",
    device_id: props.device?.id || null,
    metric_type: "cpu",
    operator: "gt",
    threshold: 80,
    severity: "warning",
    is_active: true,
    description: "",
});

const metricTypes = [
    {
        title: "CPU Usage",
        value: "cpu",
        icon: "mdi-chip",
        unit: "%",
        description: "Processor utilization",
    },
    {
        title: "Memory Usage",
        value: "memory",
        icon: "mdi-memory",
        unit: "%",
        description: "RAM utilization",
    },
    {
        title: "Disk Usage",
        value: "disk",
        icon: "mdi-harddisk",
        unit: "%",
        description: "Storage utilization",
    },
    {
        title: "Uptime",
        value: "uptime",
        icon: "mdi-clock-check",
        unit: "sec",
        description: "Time since reboot",
    },
];

const operators = [
    { title: "Greater than", value: "gt", symbol: ">" },
    { title: "Greater or equal", value: "gte", symbol: "≥" },
    { title: "Less than", value: "lt", symbol: "<" },
    { title: "Less or equal", value: "lte", symbol: "≤" },
    { title: "Equals", value: "eq", symbol: "=" },
];

const severities = [
    {
        title: "Info",
        value: "info",
        color: "info",
        icon: "mdi-information",
        description: "For awareness only",
    },
    {
        title: "Warning",
        value: "warning",
        color: "warning",
        icon: "mdi-alert",
        description: "Needs attention soon",
    },
    {
        title: "Critical",
        value: "critical",
        color: "error",
        icon: "mdi-alert-octagon",
        description: "Immediate action required",
    },
];

const selectedMetric = computed(() =>
    metricTypes.find((m) => m.value === form.metric_type),
);
const selectedOperator = computed(() =>
    operators.find((o) => o.value === form.operator),
);
const selectedSeverity = computed(() =>
    severities.find((s) => s.value === form.severity),
);

const submit = () => {
    form.post(route("alerts.store"));
};
</script>

<template>
    <Head title="Create Alert" />

    <AppLayout>
        <!-- Page Header -->
        <div class="d-flex align-center mb-6">
            <v-btn
                icon
                variant="text"
                @click="router.visit(route('alerts.index'))"
                class="mr-3"
            >
                <v-icon>mdi-arrow-left</v-icon>
            </v-btn>
            <div>
                <h1 class="text-h4 font-weight-bold mb-1">Create Alert</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Set up automated monitoring thresholds
                </p>
            </div>
        </div>

        <v-row justify="center">
            <v-col cols="12" lg="8">
                <v-card>
                    <v-card-text class="pa-6">
                        <!-- Alert Name & Device -->
                        <div class="text-center mb-6">
                            <v-avatar
                                color="primary"
                                size="64"
                                variant="tonal"
                                class="mb-3"
                            >
                                <v-icon size="32">mdi-bell-ring-outline</v-icon>
                            </v-avatar>
                            <h2 class="text-h5 font-weight-bold">
                                Alert Configuration
                            </h2>
                            <p class="text-body-2 text-medium-emphasis">
                                Define when you want to be notified
                            </p>
                        </div>

                        <v-text-field
                            v-model="form.name"
                            label="Alert Name"
                            placeholder="e.g., High CPU Warning"
                            prepend-inner-icon="mdi-label-outline"
                            :error-messages="form.errors.name"
                            class="mb-4"
                        />

                        <v-select
                            v-model="form.device_id"
                            label="Device"
                            :items="[
                                { name: 'All Devices (Global)', id: null },
                                ...devices,
                            ]"
                            item-title="name"
                            item-value="id"
                            prepend-inner-icon="mdi-server"
                            :error-messages="form.errors.device_id"
                            class="mb-6"
                            placeholder="Select a device or leave for all devices"
                        >
                            <template v-slot:item="{ props, item }">
                                <v-list-item v-bind="props">
                                    <v-list-item-subtitle v-if="item.raw.id">{{
                                        item.raw.ip_address
                                    }}</v-list-item-subtitle>
                                </v-list-item>
                            </template>
                        </v-select>

                        <v-divider class="mb-6" />

                        <!-- Metric Selection -->
                        <label
                            class="text-body-2 font-weight-medium d-block mb-3"
                        >
                            <v-icon size="16" class="mr-1"
                                >mdi-chart-line</v-icon
                            >
                            Metric to Monitor
                        </label>
                        <v-row class="mb-6">
                            <v-col
                                v-for="metric in metricTypes"
                                :key="metric.value"
                                cols="6"
                                sm="3"
                            >
                                <v-card
                                    :variant="
                                        form.metric_type === metric.value
                                            ? 'flat'
                                            : 'outlined'
                                    "
                                    :color="
                                        form.metric_type === metric.value
                                            ? 'primary'
                                            : undefined
                                    "
                                    class="text-center pa-3 cursor-pointer hover-lift"
                                    @click="form.metric_type = metric.value"
                                >
                                    <v-icon size="28" class="mb-2">{{
                                        metric.icon
                                    }}</v-icon>
                                    <div class="text-body-2 font-weight-medium">
                                        {{ metric.title }}
                                    </div>
                                    <div
                                        class="text-caption text-medium-emphasis"
                                    >
                                        {{ metric.description }}
                                    </div>
                                </v-card>
                            </v-col>
                        </v-row>

                        <!-- Condition Builder -->
                        <label
                            class="text-body-2 font-weight-medium d-block mb-3"
                        >
                            <v-icon size="16" class="mr-1"
                                >mdi-code-greater-than</v-icon
                            >
                            Trigger Condition
                        </label>
                        <v-card variant="outlined" class="mb-6">
                            <v-card-text class="pa-4">
                                <v-row align="center">
                                    <v-col cols="12" sm="4">
                                        <v-select
                                            v-model="form.operator"
                                            label="Operator"
                                            :items="operators"
                                            item-title="title"
                                            item-value="value"
                                            hide-details
                                        >
                                            <template
                                                v-slot:selection="{ item }"
                                            >
                                                <span
                                                    class="font-weight-bold text-h6 mr-2"
                                                    >{{ item.raw.symbol }}</span
                                                >
                                                {{ item.raw.title }}
                                            </template>
                                        </v-select>
                                    </v-col>
                                    <v-col cols="12" sm="4">
                                        <v-text-field
                                            v-model.number="form.threshold"
                                            label="Threshold"
                                            type="number"
                                            :suffix="selectedMetric?.unit"
                                            hide-details
                                        />
                                    </v-col>
                                    <v-col cols="12" sm="4">
                                        <v-card
                                            variant="tonal"
                                            color="primary"
                                            class="text-center pa-3"
                                        >
                                            <div
                                                class="text-caption text-medium-emphasis"
                                            >
                                                Preview
                                            </div>
                                            <div
                                                class="text-body-1 font-weight-bold"
                                            >
                                                {{ selectedMetric?.title }}
                                                {{ selectedOperator?.symbol }}
                                                {{ form.threshold
                                                }}{{ selectedMetric?.unit }}
                                            </div>
                                        </v-card>
                                    </v-col>
                                </v-row>
                            </v-card-text>
                        </v-card>

                        <!-- Severity Selection -->
                        <label
                            class="text-body-2 font-weight-medium d-block mb-3"
                        >
                            <v-icon size="16" class="mr-1">mdi-flag</v-icon>
                            Alert Severity
                        </label>
                        <v-row class="mb-6">
                            <v-col
                                v-for="sev in severities"
                                :key="sev.value"
                                cols="12"
                                sm="4"
                            >
                                <v-card
                                    :variant="
                                        form.severity === sev.value
                                            ? 'flat'
                                            : 'outlined'
                                    "
                                    :color="
                                        form.severity === sev.value
                                            ? sev.color
                                            : undefined
                                    "
                                    class="text-center pa-4 cursor-pointer hover-lift"
                                    @click="form.severity = sev.value"
                                >
                                    <v-icon size="32" class="mb-2">{{
                                        sev.icon
                                    }}</v-icon>
                                    <div class="text-body-1 font-weight-bold">
                                        {{ sev.title }}
                                    </div>
                                    <div
                                        class="text-caption"
                                        :class="
                                            form.severity === sev.value
                                                ? ''
                                                : 'text-medium-emphasis'
                                        "
                                    >
                                        {{ sev.description }}
                                    </div>
                                </v-card>
                            </v-col>
                        </v-row>

                        <!-- Description -->
                        <v-textarea
                            v-model="form.description"
                            label="Description (Optional)"
                            placeholder="Add any notes about this alert..."
                            rows="2"
                            prepend-inner-icon="mdi-note-text-outline"
                            class="mb-4"
                        />

                        <!-- Active Toggle -->
                        <v-switch
                            v-model="form.is_active"
                            color="success"
                            label="Enable alert immediately"
                            hide-details
                        />
                    </v-card-text>

                    <v-divider />

                    <v-card-actions class="pa-5">
                        <v-btn
                            variant="text"
                            @click="router.visit(route('alerts.index'))"
                        >
                            Cancel
                        </v-btn>
                        <v-spacer />
                        <v-btn
                            color="primary"
                            size="large"
                            :loading="form.processing"
                            @click="submit"
                        >
                            <v-icon start>mdi-check</v-icon>
                            Create Alert
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-col>
        </v-row>
    </AppLayout>
</template>

<style scoped>
.cursor-pointer {
    cursor: pointer;
}
</style>

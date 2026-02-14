<script setup>
import { ref, computed } from "vue";
import { Head, useForm, router } from "@inertiajs/vue3";
import AppLayout from "@/Layouts/AppLayout.vue";

const props = defineProps({
    alert: Object,
    devices: Array,
    metricTypes: Array,
    operators: Array,
    severities: Array,
});

const form = useForm({
    name: props.alert.name,
    device_id: props.alert.device_id,
    metric_type: props.alert.metric_type,
    operator: props.alert.operator,
    threshold: props.alert.threshold,
    severity: props.alert.severity,
    is_active: props.alert.is_active,
    description: props.alert.description || "",
});

const selectedMetric = computed(() =>
    props.metricTypes.find((m) => m.value === form.metric_type),
);
const selectedOperator = computed(() =>
    props.operators.find((o) => o.value === form.operator),
);
const selectedSeverity = computed(() =>
    props.severities.find((s) => s.value === form.severity),
);

const submit = () => {
    form.put(route("alerts.update", props.alert.id));
};

const deleteAlert = () => {
    if (confirm("Are you sure you want to delete this alert?")) {
        router.delete(route("alerts.destroy", props.alert.id));
    }
};
</script>

<template>
    <Head :title="`Edit ${alert.name}`" />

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
            <div class="flex-grow-1">
                <h1 class="text-h4 font-weight-bold mb-1">Edit Alert</h1>
                <p class="text-body-2 text-medium-emphasis mb-0">
                    Update monitoring threshold configuration
                </p>
            </div>
            <v-btn
                color="error"
                variant="tonal"
                prepend-icon="mdi-delete"
                @click="deleteAlert"
            >
                Delete
            </v-btn>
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
                                Update when you want to be notified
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
                                    <v-icon size="28" class="mb-2">
                                        {{
                                            metric.value === "cpu"
                                                ? "mdi-chip"
                                                : metric.value === "memory"
                                                  ? "mdi-memory"
                                                  : metric.value === "disk"
                                                    ? "mdi-harddisk"
                                                    : metric.value === "uptime"
                                                      ? "mdi-clock-check"
                                                      : "mdi-chart-line"
                                        }}
                                    </v-icon>
                                    <div class="text-body-2 font-weight-medium">
                                        {{ metric.label }}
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
                                            item-title="label"
                                            item-value="value"
                                            hide-details
                                        />
                                    </v-col>
                                    <v-col cols="12" sm="4">
                                        <v-text-field
                                            v-model.number="form.threshold"
                                            label="Threshold"
                                            type="number"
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
                                                {{ selectedMetric?.label }}
                                                {{ selectedOperator?.label }}
                                                {{ form.threshold }}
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
                                    <v-icon size="32" class="mb-2">
                                        {{
                                            sev.value === "info"
                                                ? "mdi-information"
                                                : sev.value === "warning"
                                                  ? "mdi-alert"
                                                  : "mdi-alert-octagon"
                                        }}
                                    </v-icon>
                                    <div class="text-body-1 font-weight-bold">
                                        {{ sev.label }}
                                    </div>
                                    <div
                                        class="text-caption"
                                        :class="
                                            form.severity === sev.value
                                                ? ''
                                                : 'text-medium-emphasis'
                                        "
                                    >
                                        {{
                                            sev.value === "info"
                                                ? "For awareness only"
                                                : sev.value === "warning"
                                                  ? "Needs attention soon"
                                                  : "Immediate action required"
                                        }}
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
                            label="Alert is enabled"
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
                            Save Changes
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
.hover-lift:hover {
    transform: translateY(-2px);
    transition: transform 0.2s;
}
</style>

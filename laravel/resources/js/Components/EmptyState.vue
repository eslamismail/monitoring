<script setup>
/**
 * EmptyState — Reusable empty/no-data state with icon, title, subtitle, and action slot.
 * Used across Devices, Alerts, Incidents, DeviceGroups, and Users pages.
 */
defineProps({
    icon: { type: String, default: "mdi-magnify" },
    iconColor: { type: String, default: "primary" },
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
});
</script>

<template>
    <v-card class="text-center pa-12">
        <v-icon :size="80" :color="iconColor" class="mb-4">{{ icon }}</v-icon>
        <h2 class="text-h5 font-weight-medium mb-2">{{ title }}</h2>
        <p
            v-if="subtitle"
            class="text-body-2 text-medium-emphasis mb-6 mx-auto"
            style="max-width: 400px"
        >
            {{ subtitle }}
        </p>
        <slot name="action" />
    </v-card>
</template>

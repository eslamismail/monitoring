<script setup>
/**
 * FilterBar — Reusable filter bar wrapping search + selects in a card.
 * Used on Devices, Alerts, and Incidents index pages.
 */
defineProps({
    loading: { type: Boolean, default: false },
});
</script>

<template>
    <v-card class="mb-6">
        <v-card-text class="pa-4">
            <v-row align="center">
                <slot />
            </v-row>
        </v-card-text>
    </v-card>
</template>

<script setup>
/**
 * StatCard — Reusable stat card with gradient top accent.
 * Used in Incidents stats, Devices summary stats, etc.
 */
defineProps({
    value: { type: [String, Number], required: true },
    label: { type: String, required: true },
    icon: { type: String, default: "" },
    iconColor: { type: String, default: "primary" },
    color: { type: String, default: "primary" },
    clickable: { type: Boolean, default: false },
});

defineEmits(["click"]);
</script>

<template>
    <v-card
        :variant="'tonal'"
        :color="color"
        class="text-center pa-3"
        :class="{ 'cursor-pointer': clickable }"
        @click="$emit('click')"
    >
        <div v-if="icon" class="mb-1">
            <v-icon :color="iconColor" size="24">{{ icon }}</v-icon>
        </div>
        <div class="text-h5 font-weight-bold">{{ value }}</div>
        <div class="text-caption">{{ label }}</div>
    </v-card>
</template>

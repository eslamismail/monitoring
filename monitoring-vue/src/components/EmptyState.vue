<script setup>
defineProps({
    icon: { type: String, default: "mdi-alert-circle-outline" },
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
});
</script>

<template>
    <div
        class="text-center pa-8 py-16 bg-surface-variant rounded-xl border-dashed"
    >
        <v-icon size="64" color="medium-emphasis" class="mb-4">{{
            icon
        }}</v-icon>
        <h2 class="text-h5 font-weight-bold mb-2">{{ title }}</h2>
        <p
            class="text-body-1 text-medium-emphasis mb-6 mx-auto"
            style="max-width: 400px"
        >
            {{ subtitle }}
        </p>
        <slot name="action" />
    </div>
</template>

<style scoped>
.border-dashed {
    border: 2px dashed rgba(var(--v-border-color), 0.15) !important;
}
</style>

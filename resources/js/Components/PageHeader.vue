<script setup>
/**
 * PageHeader — Reusable page header with title, subtitle, and actions slot.
 * Used on every main page to ensure consistent layout.
 */
defineProps({
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
});
</script>

<template>
    <div class="d-flex flex-wrap align-center justify-space-between mb-6">
        <div>
            <h1 class="text-h4 font-weight-bold mb-1">{{ title }}</h1>
            <p v-if="subtitle" class="text-body-2 text-medium-emphasis mb-0">
                {{ subtitle }}
            </p>
        </div>
        <div class="d-flex align-center gap-3 mt-3 mt-md-0">
            <slot name="actions" />
        </div>
    </div>
</template>

<script setup>
const props = defineProps({
    modelValue: Boolean,
    title: String,
    message: String,
    confirmText: { type: String, default: "Confirm" },
    confirmColor: { type: String, default: "primary" },
});
const emit = defineEmits(["update:modelValue", "confirm"]);
</script>

<template>
    <v-dialog
        :model-value="modelValue"
        @update:model-value="(v) => emit('update:modelValue', v)"
        max-width="400"
    >
        <v-card class="pa-4 rounded-xl">
            <v-card-title class="text-h6 font-weight-bold">{{
                title
            }}</v-card-title>
            <v-card-text class="text-body-1 text-medium-emphasis">{{
                message
            }}</v-card-text>
            <v-card-actions class="mt-4">
                <v-spacer />
                <v-btn variant="text" @click="emit('update:modelValue', false)"
                    >Cancel</v-btn
                >
                <v-btn
                    :color="confirmColor"
                    variant="tonal"
                    class="px-6 rounded-lg font-weight-bold"
                    @click="emit('confirm')"
                >
                    {{ confirmText }}
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script setup>
/**
 * ConfirmDialog — Reusable Vuetify confirmation dialog.
 * Replaces browser confirm() and manual dialog patterns throughout the app.
 */
const props = defineProps({
    modelValue: { type: Boolean, default: false },
    title: { type: String, default: "Confirm Action" },
    message: { type: String, default: "Are you sure?" },
    confirmText: { type: String, default: "Confirm" },
    cancelText: { type: String, default: "Cancel" },
    confirmColor: { type: String, default: "error" },
    icon: { type: String, default: "mdi-alert-circle-outline" },
    loading: { type: Boolean, default: false },
    maxWidth: { type: [Number, String], default: 420 },
});

const emit = defineEmits(["update:modelValue", "confirm", "cancel"]);

const close = () => {
    emit("update:modelValue", false);
    emit("cancel");
};

const confirm = () => {
    emit("confirm");
};
</script>

<template>
    <v-dialog
        :model-value="modelValue"
        @update:model-value="emit('update:modelValue', $event)"
        :max-width="maxWidth"
    >
        <v-card rounded="lg">
            <v-card-title
                class="pa-6 pb-2 text-h6 font-weight-bold d-flex align-center"
            >
                <v-icon :color="confirmColor" class="mr-2">{{ icon }}</v-icon>
                {{ title }}
            </v-card-title>
            <v-card-text class="pa-6 pt-2 text-body-2">
                <slot>{{ message }}</slot>
            </v-card-text>
            <v-card-actions class="pa-6 pt-0">
                <v-spacer />
                <v-btn variant="text" @click="close" :disabled="loading">
                    {{ cancelText }}
                </v-btn>
                <v-btn
                    :color="confirmColor"
                    variant="flat"
                    @click="confirm"
                    :loading="loading"
                    elevation="0"
                >
                    {{ confirmText }}
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

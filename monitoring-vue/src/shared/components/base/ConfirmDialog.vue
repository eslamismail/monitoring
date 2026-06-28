<script setup>
import { watch, onBeforeUnmount } from "vue";
const props = defineProps({
  modelValue: Boolean,
  title: String,
  message: String,
  confirmText: { type: String, default: "Confirm" },
  confirmColor: { type: String, default: "primary" },
  loading: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue", "confirm"]);

const handleKeydown = (e) => {
  if (!props.modelValue || props.loading) return;

  if (e.key === "Escape") {
    e.preventDefault();
    emit("update:modelValue", false);
    return;
  }

  if (e.key === "Enter" || e.key === " ") {
    // If user focused the cancel button, let it handle its own click natively
    if (
      document.activeElement &&
      document.activeElement.classList.contains("confirm-dialog__cancel")
    ) {
      return;
    }
    e.preventDefault();
    emit("confirm");
  }
};

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener("keydown", handleKeydown);
    } else {
      window.removeEventListener("keydown", handleKeydown);
    }
  },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleKeydown);
});
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="(v) => !loading && emit('update:modelValue', v)"
    max-width="420"
    :persistent="loading"
  >
    <div class="confirm-dialog">
      <div class="confirm-dialog__header">
        <div class="confirm-dialog__icon-wrap">
          <v-icon color="error" size="22">mdi-alert-circle-outline</v-icon>
        </div>
        <h2 class="confirm-dialog__title">{{ title }}</h2>
      </div>
      <p v-if="message" class="confirm-dialog__message">{{ message }}</p>
      <div class="confirm-dialog__actions">
        <v-btn
          variant="text"
          class="confirm-dialog__cancel"
          :disabled="loading"
          @click="emit('update:modelValue', false)"
          >Cancel</v-btn
        >
        <v-btn
          :color="confirmColor"
          variant="flat"
          class="confirm-dialog__confirm"
          :loading="loading"
          :disabled="loading"
          @click="emit('confirm')"
          >{{ confirmText }}</v-btn
        >
      </div>
    </div>
  </v-dialog>
</template>

<style scoped>
.confirm-dialog {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 18px;
  padding: 28px;
}

.confirm-dialog__header {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 12px;
}

.confirm-dialog__icon-wrap {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: rgba(var(--v-theme-error), 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.confirm-dialog__title {
  font-size: 1.05rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.95);
}

.confirm-dialog__message {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
  margin-bottom: 24px;
  line-height: 1.6;
}

.confirm-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.confirm-dialog__cancel {
  color: rgba(var(--v-theme-on-surface), 0.5) !important;
}

.confirm-dialog__confirm {
  min-width: 100px;
  font-weight: 700 !important;
}
</style>

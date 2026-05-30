<script setup lang="ts">
import { computed, watch } from "vue";
import { useUserForm } from "@composables/useUserForm";
import type { User } from "@shared/types";

const props = defineProps<{
  modelValue: boolean;
  user?: User | null;
}>();

const emit = defineEmits(["update:modelValue", "saved"]);

const { form, saving, formError, resetForm, populateForm, submit } =
  useUserForm();

const isEdit = computed(() => !!props.user);

const roleOptions = [
  { title: "Administrator", value: "admin" },
  { title: "User", value: "user" },
];

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      if (props.user) {
        populateForm(props.user);
      } else {
        resetForm();
      }
    }
  },
);

const handleSave = async () => {
  const success = await submit();
  if (success) {
    emit("saved");
    emit("update:modelValue", false);
  }
};
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
    max-width="480"
    persistent
  >
    <v-card rounded="xl">
      <v-card-title class="pa-5 pb-2">
        <v-icon class="mr-2" color="primary">
          {{ isEdit ? "mdi-account-edit-outline" : "mdi-account-plus-outline" }}
        </v-icon>
        {{ isEdit ? "Edit User" : "Create User" }}
      </v-card-title>

      <v-card-text class="px-5 pt-2">
        <v-alert
          v-if="formError"
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ formError }}
        </v-alert>

        <v-text-field
          v-model="form.name"
          label="Full Name"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="mdi-account-outline"
          class="mb-3"
          hide-details="auto"
        />
        <v-text-field
          v-model="form.email"
          label="Email"
          type="email"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="mdi-email-outline"
          class="mb-3"
          hide-details="auto"
        />
        <v-text-field
          v-model="form.password"
          :label="isEdit ? 'New Password' : 'Password'"
          type="password"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="mdi-lock-outline"
          class="mb-3"
          :hint="isEdit ? 'Leave blank to keep current password' : ''"
          :persistent-hint="isEdit"
          hide-details="auto"
        />
        <v-select
          v-model="form.role"
          label="Role"
          :items="roleOptions"
          item-title="title"
          item-value="value"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="mdi-shield-account-outline"
          hide-details="auto"
        />
      </v-card-text>

      <v-card-actions class="pa-5 pt-0">
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)"
          >Cancel</v-btn
        >
        <v-btn
          color="primary"
          variant="flat"
          :loading="saving"
          @click="handleSave"
        >
          {{ isEdit ? "Save Changes" : "Create User" }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

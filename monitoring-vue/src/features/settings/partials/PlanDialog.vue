<script setup lang="ts">
import { computed, watch } from "vue";
import { usePlanForm } from "@composables/usePlanForm";

const props = defineProps<{
  modelValue: boolean;
  plan?: any | null;
}>();

const emit = defineEmits(["update:modelValue", "saved"]);

const { form, featureForm, loading, resetForm, populateForm, submit } =
  usePlanForm();

const isEdit = computed(() => !!props.plan);

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      if (props.plan) {
        populateForm(props.plan);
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
    max-width="600px"
    persistent
  >
    <v-card rounded="xl" class="pa-4">
      <v-card-title class="text-h5 font-weight-bold">
        {{ isEdit ? "Edit" : "Create" }} Subscription Plan
      </v-card-title>
      <v-card-text>
        <v-form>
          <v-row>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.name"
                label="Plan Name"
                variant="outlined"
                required
                hide-details="auto"
              ></v-text-field>
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.price"
                label="Price"
                type="number"
                prefix="$"
                variant="outlined"
                required
                hide-details="auto"
              ></v-text-field>
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.max_devices"
                label="Max Devices"
                type="number"
                variant="outlined"
                required
                hide-details="auto"
              ></v-text-field>
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.retention_days"
                label="Retention Days"
                type="number"
                variant="outlined"
                required
                hide-details="auto"
              ></v-text-field>
            </v-col>
            <v-col cols="12">
              <v-select
                v-model="form.billing_cycle"
                label="Billing Cycle"
                :items="['monthly', 'annually']"
                variant="outlined"
                required
                hide-details="auto"
              ></v-select>
            </v-col>
            <v-col cols="12" sm="6">
              <v-select
                v-model="featureForm.aiAlerts"
                label="AI Alerts Level"
                :items="[
                  'Basic AI Alerts',
                  'Advanced AI Alerts',
                  'Full AI Suite',
                ]"
                variant="outlined"
                clearable
                hide-details="auto"
              ></v-select>
            </v-col>
            <v-col cols="12" sm="6">
              <v-select
                v-model="featureForm.support"
                label="Support Tier"
                :items="[
                  'Standard Support',
                  'Priority Support',
                  '24/7 Dedicated Support',
                ]"
                variant="outlined"
                clearable
                hide-details="auto"
              ></v-select>
            </v-col>
            <v-col cols="12">
              <p class="text-subtitle-2 mb-2">Additional Features</p>
              <v-row no-gutters>
                <v-col cols="12" sm="6">
                  <v-checkbox
                    v-model="featureForm.dbMonitor"
                    label="Database Monitoring"
                    color="primary"
                    density="compact"
                    hide-details
                  ></v-checkbox>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-checkbox
                    v-model="featureForm.customOids"
                    label="Custom OIDs"
                    color="primary"
                    density="compact"
                    hide-details
                  ></v-checkbox>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-checkbox
                    v-model="featureForm.dockerSupport"
                    label="Docker Support"
                    color="primary"
                    density="compact"
                    hide-details
                  ></v-checkbox>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-checkbox
                    v-model="featureForm.customReporting"
                    label="Custom Reporting"
                    color="primary"
                    density="compact"
                    hide-details
                  ></v-checkbox>
                </v-col>
              </v-row>
            </v-col>
            <v-col cols="12">
              <v-switch
                v-model="form.is_active"
                label="Plan Active"
                color="primary"
                inset
                hide-details
              ></v-switch>
            </v-col>
          </v-row>
        </v-form>
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer></v-spacer>
        <v-btn variant="text" @click="emit('update:modelValue', false)"
          >Cancel</v-btn
        >
        <v-btn
          color="primary"
          variant="elevated"
          rounded="lg"
          :loading="loading"
          @click="handleSave"
        >
          Save Changes
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

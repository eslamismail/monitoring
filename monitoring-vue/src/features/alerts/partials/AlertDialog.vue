<script setup lang="ts">
import { computed, watch } from "vue";
import { useAlertForm } from "@composables/useAlertForm";

const props = defineProps<{
  modelValue: boolean;
  alert?: any | null;
}>();

const emit = defineEmits(["update:modelValue", "saved"]);

const { form, processing, errors, resetForm, populateForm, submit } =
  useAlertForm();

const isEdit = computed(() => !!props.alert);

const metricTypes = [
  { title: "CPU Usage", value: "cpu", icon: "mdi-chip" },
  { title: "Memory Usage", value: "memory", icon: "mdi-memory" },
  { title: "Disk Usage", value: "disk", icon: "mdi-harddisk" },
  { title: "Uptime", value: "uptime", icon: "mdi-clock-check" },
  { title: "Offline Status", value: "offline", icon: "mdi-lan-disconnect" },
  { title: "AI Anomaly", value: "ai_anomaly", icon: "mdi-robot-vacuum" },
];

const operators = [
  { title: "Greater than", value: "gt", symbol: ">" },
  { title: "Less than", value: "lt", symbol: "<" },
  { title: "Equals", value: "eq", symbol: "=" },
];

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      if (props.alert) {
        populateForm(props.alert);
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
    max-width="600"
    persistent
  >
    <v-card rounded="xl">
      <v-card-title class="pa-5 pb-2">
        <v-icon class="mr-2" color="primary">
          {{ isEdit ? "mdi-bell-ring-outline" : "mdi-bell-plus-outline" }}
        </v-icon>
        {{ isEdit ? "Edit Alert" : "Create Alert" }}
      </v-card-title>

      <v-card-text class="px-5 pt-2">
        <v-text-field
          v-model="form.name"
          label="Alert Name"
          variant="outlined"
          density="comfortable"
          class="mb-4"
          :error-messages="errors.name"
          hide-details="auto"
        />

        <v-row>
          <v-col cols="12" sm="6">
            <v-select
              v-model="form.metric_type"
              label="Metric"
              :items="metricTypes"
              item-title="title"
              item-value="value"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-select
              v-model="form.operator"
              label="Operator"
              :items="operators"
              item-title="title"
              item-value="value"
              variant="outlined"
              density="comfortable"
              :disabled="form.metric_type === 'offline'"
              hide-details="auto"
            />
          </v-col>
          <v-col cols="12">
            <v-text-field
              v-model.number="form.threshold"
              label="Threshold"
              type="number"
              variant="outlined"
              density="comfortable"
              :disabled="form.metric_type === 'offline'"
              :suffix="
                form.metric_type === 'uptime'
                  ? ' minutes'
                  : form.metric_type === 'offline'
                    ? ''
                    : ' %'
              "
              :hint="
                form.metric_type === 'uptime' && form.threshold >= 60
                  ? `≈ ${(form.threshold / 60).toFixed(2)} hours`
                  : form.metric_type === 'offline'
                    ? 'Offline = 1, Online = 0'
                    : ''
              "
              persistent-hint
              hide-details="auto"
            />
          </v-col>
        </v-row>

        <v-select
          v-model="form.severity"
          label="Severity"
          :items="['critical', 'warning', 'info']"
          variant="outlined"
          density="comfortable"
          class="mt-4 mb-4"
          hide-details="auto"
        />

        <v-textarea
          v-model="form.description"
          label="Description"
          rows="2"
          variant="outlined"
          density="comfortable"
          class="mb-2"
          hide-details="auto"
        />

        <v-switch
          v-model="form.is_active"
          label="Active"
          color="success"
          hide-details
          inset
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
          :loading="processing"
          @click="handleSave"
        >
          {{ isEdit ? "Save Changes" : "Create Alert" }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

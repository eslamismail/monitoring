<script setup>
import { onMounted } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import DeviceFormWizard from "./partials/DeviceFormWizard.vue";
import { useDeviceForm } from "@composables/useDeviceForm";
import { deviceService } from "@api";

const router = useRouter();

const {
  step,
  testing,
  testResult,
  processing,
  errors,
  form,
  steps,
  pollingIntervals,
  currentPort,
  testConnection,
  addCustomMetric,
  removeCustomMetric,
  addDatabase,
  removeDatabase,
  jumpToErrorStep,
} = useDeviceForm();

const submit = async () => {
  processing.value = true;
  errors.value = {};
  try {
    await deviceService.create(form);
    router.push({ name: "devices.index" });
  } catch (err) {
    if (err.response?.status === 422) {
      errors.value = err.response.data.errors;
      jumpToErrorStep(Object.keys(errors.value));
    } else {
      errors.value = {
        general: err.message || "An unexpected error occurred.",
      };
    }
  } finally {
    processing.value = false;
  }
};
</script>

<template>
  <div class="device-form-page">
    <PageHeader
      title="Add New Device"
      subtitle="Expand your infrastructure monitoring"
      class="mb-8"
    />

    <DeviceFormWizard
      :step="step"
      :steps="steps"
      :form="form"
      :errors="errors"
      :current-port="currentPort"
      :polling-intervals="pollingIntervals"
      :testing="testing"
      :test-result="testResult"
      :processing="processing"
      sidebar-title="Configuration"
      sidebar-subtitle="Complete the steps to add your device"
      sidebar-badge-label="End-to-End Encryption"
      sidebar-badge-text="Your connection details are encrypted and stored securely."
      submit-label="Save Device"
      @update:step="step = $event"
      @update:current-port="currentPort = $event"
      @test-connection="testConnection"
      @submit="submit"
      @add-custom-metric="addCustomMetric"
      @remove-custom-metric="removeCustomMetric"
      @add-database="addDatabase"
      @remove-database="removeDatabase"
    />
  </div>
</template>

<style scoped>
.device-form-page {
  max-width: 1400px;
  margin: 0 auto;
}
</style>

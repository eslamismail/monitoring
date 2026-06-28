<script setup>
import { ref, onMounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import DeviceFormWizard from "./partials/DeviceFormWizard.vue";
import { useDeviceForm } from "@composables/useDeviceForm";
import { deviceService } from "@api";

const router = useRouter();
const route = useRoute();

const loading = ref(true);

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
  populateFromDevice,
  jumpToErrorStep,
} = useDeviceForm();

// Eagerly load API requests immediately before the component is mounted
const initDataPromise = deviceService.getById(route.params.id);

onMounted(async () => {
  try {
    const deviceRes = await initDataPromise;
    const device = deviceRes.device;
    if (device) {
      populateFromDevice(device);
    }
  } catch (err) {
    if (err.response?.status === 404) {
      router.push({ name: "devices.index" });
      return;
    }
  } finally {
    loading.value = false;
  }
});

const submit = async () => {
  processing.value = true;
  errors.value = {};
  try {
    await deviceService.update(route.params.id, form);
    router.push({ name: "devices.show", params: { id: route.params.id } });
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
      title="Edit Device"
      subtitle="Update your infrastructure monitoring configuration"
      class="mb-8"
    />

    <div
      v-if="loading"
      class="d-flex align-center justify-center fill-height"
      style="min-height: 400px"
    >
      <v-progress-circular indeterminate color="primary" size="64" />
    </div>

    <DeviceFormWizard
      v-else
      :step="step"
      :steps="steps"
      :form="form"
      :errors="errors"
      :current-port="currentPort"
      :polling-intervals="pollingIntervals"
      :testing="testing"
      :test-result="testResult"
      :processing="processing"
      sidebar-title="Update Config"
      sidebar-subtitle="Modify settings for this device"
      sidebar-badge-label="Secure Updates"
      sidebar-badge-text="Sensitive credentials are never exposed in plain text."
      submit-label="Save Changes"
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

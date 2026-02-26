<script setup>
import { ref, reactive, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import PageHeader from "../../components/PageHeader.vue";
import axios from "../../utils/axios";

const route = useRoute();
const router = useRouter();

const devices = ref([]);
const loading = ref(true);
const processing = ref(false);
const errors = ref({});

const form = reactive({
  name: "",
  device_id: null,
  metric_type: "cpu",
  operator: "gt",
  threshold: 80,
  severity: "warning",
  is_active: true,
  description: "",
});

const metricTypes = [
  { title: "CPU Usage", value: "cpu", icon: "mdi-chip" },
  { title: "Memory Usage", value: "memory", icon: "mdi-memory" },
  { title: "Disk Usage", value: "disk", icon: "mdi-harddisk" },
  { title: "Uptime", value: "uptime", icon: "mdi-clock-check" },
  { title: "Offline Status", value: "offline", icon: "mdi-lan-disconnect" },
];

const operators = [
  { title: "Greater than", value: "gt", symbol: ">" },
  { title: "Less than", value: "lt", symbol: "<" },
  { title: "Equals", value: "eq", symbol: "=" },
];

onMounted(async () => {
  try {
    const [devicesResponse, alertResponse] = await Promise.all([
      axios.get("/devices"),
      axios.get(`/alerts/${route.params.id}`),
    ]);

    devices.value = devicesResponse.data.data || devicesResponse.data;

    const alertData = alertResponse.data;

    form.name = alertData.name;
    form.device_id = alertData.device_id;
    form.metric_type = alertData.metric_type;
    form.operator = alertData.operator;
    form.threshold = alertData.threshold;
    form.severity = alertData.severity;
    form.is_active = Boolean(alertData.is_active);
    form.description = alertData.description;
  } catch (err) {
    console.error("Failed to fetch data:", err);
  } finally {
    loading.value = false;
  }
});

watch(
  () => form.metric_type,
  (newType) => {
    if (newType === "offline") {
      form.operator = "eq";
      form.threshold = 1;
    }
  },
);

const submit = async () => {
  processing.value = true;
  errors.value = {};
  try {
    await axios.put(`/alerts/${route.params.id}`, form);
    router.push({ name: "alerts.index" });
  } catch (err) {
    if (err.response?.status === 422) errors.value = err.response.data.errors;
    else console.error("Update failed:", err);
  } finally {
    processing.value = false;
  }
};
</script>

<template>
  <div v-if="!loading">
    <PageHeader title="Edit Alert" subtitle="Update monitoring thresholds" />

    <v-row justify="center">
      <v-col cols="12" lg="8">
        <v-card class="pa-6 border" variant="flat">
          <v-text-field
            v-model="form.name"
            label="Alert Name"
            :error-messages="errors.name"
          />
          <v-select
            v-model="form.device_id"
            label="Device (Global if empty)"
            :items="devices"
            item-title="name"
            item-value="id"
            clearable
          />

          <v-divider class="my-4" />

          <v-row>
            <v-col cols="12" sm="4"
              ><v-select
                v-model="form.metric_type"
                label="Metric"
                :items="metricTypes"
                item-title="title"
                item-value="value"
            /></v-col>
            <v-col cols="12" sm="4"
              ><v-select
                v-model="form.operator"
                label="Operator"
                :items="operators"
                item-title="title"
                item-value="value"
                :disabled="form.metric_type === 'offline'"
            /></v-col>
            <v-col cols="12" sm="4">
              <v-text-field
                v-model.number="form.threshold"
                label="Threshold"
                type="number"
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
              />
            </v-col>
          </v-row>

          <v-select
            v-model="form.severity"
            label="Severity"
            :items="['critical', 'warning', 'info']"
            class="mt-4"
          />
          <v-textarea v-model="form.description" label="Description" rows="2" />
          <v-switch v-model="form.is_active" label="Active" color="success" />
          <v-divider class="my-4" />

          <div class="d-flex">
            <v-btn variant="text" @click="router.back()">Cancel</v-btn>
            <v-spacer />
            <v-btn color="primary" :loading="processing" @click="submit"
              >Save Changes</v-btn
            >
          </div>
        </v-card>
      </v-col>
    </v-row>
  </div>
  <div v-else class="d-flex justify-center mt-10">
    <v-progress-circular indeterminate color="primary"></v-progress-circular>
  </div>
</template>

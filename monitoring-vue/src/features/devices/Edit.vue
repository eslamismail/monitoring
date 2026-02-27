<script setup>
import { ref, reactive, onMounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import PageHeader from "@common/PageHeader.vue";
import { deviceService } from "@api";
import axios from "@utils/axios";

const router = useRouter();
const route = useRoute();

const step = ref(1);
const loading = ref(true);
const testing = ref(false);
const testResult = ref(null);
const groups = ref([]);
const processing = ref(false);
const errors = ref({});

const form = reactive({
  name: "",
  hostname: "",
  ip_address: "",
  gpu_oid: "",
  snmp_version: 2,
  snmp_community: "public",
  snmp_username: "",
  snmp_auth_protocol: "SHA",
  snmp_auth_password: "",
  snmp_priv_protocol: "AES",
  snmp_priv_password: "",
  snmp_security_level: "authPriv",
  snmp_port: 161,
  polling_interval: 60,
  device_group_id: null,
  notes: "",
});

const steps = [
  { title: "Basic Info", icon: "mdi-server-outline" },
  { title: "SNMP Config", icon: "mdi-network-outline" },
  { title: "Test", icon: "mdi-connection" },
  { title: "Finish", icon: "mdi-check-circle-outline" },
];

const pollingIntervals = [
  { title: "1 second", value: 1 },
  { title: "5 seconds", value: 5 },
  { title: "10 seconds", value: 10 },
  { title: "30 seconds", value: 30 },
  { title: "1 minute", value: 60 },
  { title: "5 minutes", value: 300 },
];

// Eagerly load API requests immediately before the component is mounted
const initDataPromise = Promise.all([
  deviceService.getGroups(),
  deviceService.getById(route.params.id),
]);

onMounted(async () => {
  try {
    const [groupsRes, deviceRes] = await initDataPromise;
    groups.value = groupsRes;
    const device = deviceRes.device;

    if (device) {
      Object.keys(form).forEach((key) => {
        // First try the exact key (e.g. ip_address)
        if (device[key] !== undefined && device[key] !== null) {
          form[key] = device[key];
        } else {
          // Then try the camelCase equivalent (e.g. ipAddress)
          const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
          if (device[camelKey] !== undefined && device[camelKey] !== null) {
            form[key] = device[camelKey];
          }
        }
      });
    }
  } catch (err) {
    console.error("Failed to fetch device data:", err);
  } finally {
    loading.value = false;
  }
});

const testConnection = async () => {
  testing.value = true;
  testResult.value = null;
  try {
    const response = await axios.post("/devices/test-connection", form);
    testResult.value = response.data;
  } catch (err) {
    testResult.value = {
      success: false,
      message: err.response?.data?.message || err.message,
    };
  } finally {
    testing.value = false;
  }
};

const submit = async () => {
  processing.value = true;
  errors.value = {};
  try {
    await deviceService.update(route.params.id, form);
    router.push({ name: "devices.show", params: { id: route.params.id } });
  } catch (err) {
    if (err.response?.status === 422) {
      errors.value = err.response.data.errors;
    } else {
      console.error("Save failed:", err);
    }
  } finally {
    processing.value = false;
  }
};
</script>

<template>
  <div>
    <PageHeader
      title="Edit Device"
      subtitle="Update SNMP monitoring configuration"
    />

    <div
      v-if="loading"
      class="d-flex align-center justify-center fill-height"
      style="min-height: 400px"
    >
      <v-progress-circular indeterminate color="primary" />
    </div>

    <v-row v-else justify="center">
      <v-col cols="12" lg="10">
        <v-stepper
          v-model="step"
          :items="steps.map((s) => s.title)"
          hide-actions
          flat
          border
          class="mb-6"
        >
          <template v-slot:item.1>
            <v-card flat class="pa-4">
              <v-text-field
                v-model="form.name"
                label="Device Name"
                :error-messages="errors.name"
              />
              <v-row>
                <v-col cols="8"
                  ><v-text-field
                    v-model="form.ip_address"
                    label="IP Address"
                    :error-messages="errors.ip_address"
                /></v-col>
                <v-col cols="4"
                  ><v-text-field
                    v-model.number="form.snmp_port"
                    label="Port"
                    type="number"
                /></v-col>
              </v-row>
              <v-select
                v-model="form.device_group_id"
                label="Group"
                :items="groups"
                item-title="name"
                item-value="id"
                clearable
              />
            </v-card>
          </template>

          <template v-slot:item.2>
            <v-card flat class="pa-4">
              <v-select
                v-model="form.snmp_version"
                label="SNMP Version"
                :items="[1, 2, 3]"
              />
              <v-text-field
                v-if="form.snmp_version < 3"
                v-model="form.snmp_community"
                label="Community String"
              />
              <template v-else>
                <v-text-field v-model="form.snmp_username" label="Username" />
                <v-select
                  v-model="form.snmp_security_level"
                  label="Security Level"
                  :items="['noAuthNoPriv', 'authNoPriv', 'authPriv']"
                />
                <v-row v-if="form.snmp_security_level !== 'noAuthNoPriv'">
                  <v-col cols="6"
                    ><v-select
                      v-model="form.snmp_auth_protocol"
                      label="Auth Protocol"
                      :items="['MD5', 'SHA']"
                  /></v-col>
                  <v-col cols="6"
                    ><v-text-field
                      v-model="form.snmp_auth_password"
                      label="Auth Password"
                      type="password"
                  /></v-col>
                </v-row>
                <v-row v-if="form.snmp_security_level === 'authPriv'">
                  <v-col cols="6"
                    ><v-select
                      v-model="form.snmp_priv_protocol"
                      label="Privacy Protocol"
                      :items="['DES', 'AES']"
                  /></v-col>
                  <v-col cols="6"
                    ><v-text-field
                      v-model="form.snmp_priv_password"
                      label="Privacy Password"
                      type="password"
                  /></v-col>
                </v-row>
              </template>
            </v-card>
          </template>

          <template v-slot:item.3>
            <v-card flat class="pa-8 text-center">
              <v-btn
                color="primary"
                size="large"
                :loading="testing"
                @click="testConnection"
                prepend-icon="mdi-lan-connect"
                >Test Connection</v-btn
              >
              <v-alert
                v-if="testResult"
                :type="testResult.success ? 'success' : 'error'"
                class="mt-6"
                variant="tonal"
              >
                {{ testResult.message }}
              </v-alert>
            </v-card>
          </template>

          <template v-slot:item.4>
            <v-card flat class="pa-4">
              <v-select
                v-model="form.polling_interval"
                label="Polling Interval"
                :items="pollingIntervals"
                item-title="title"
                item-value="value"
              />
              <v-textarea v-model="form.notes" label="Notes" rows="3" />
            </v-card>
          </template>
        </v-stepper>

        <div class="d-flex pa-4">
          <v-btn v-if="step > 1" variant="text" @click="step--">Back</v-btn>
          <v-spacer />
          <v-btn v-if="step < 4" color="primary" @click="step++"
            >Continue</v-btn
          >
          <v-btn v-else color="success" :loading="processing" @click="submit"
            >Save Changes</v-btn
          >
        </div>
      </v-col>
    </v-row>
  </div>
</template>

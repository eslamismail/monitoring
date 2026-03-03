<script setup>
import { ref, reactive, computed, watch, onMounted } from "vue";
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
  connection_type: "snmp",
  hostname: "",
  ip_address: "",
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
  winrm_port: 5985,
  winrm_use_https: false,
  winrm_username: "",
  winrm_password: "",
  winrm_verify_ssl: false,
  agent_port: 3001,
  agent_token: "",
  agent_use_https: false,
  device_group_id: null,
  notes: "",
  custom_oids: [],
});

watch(
  () => form.connection_type,
  (newType) => {
    if (newType === "snmp") {
      form.snmp_port = 161;
    } else if (newType === "winrm") {
      form.winrm_port = 5985;
    } else {
      form.agent_port = 3001;
    }
  },
);

const steps = computed(() => {
  const baseSteps = [{ title: "Basic Info", icon: "mdi-server-outline" }];

  if (form.connection_type === "snmp") {
    baseSteps.push({ title: "SNMP Config", icon: "mdi-network-outline" });
  } else if (form.connection_type === "winrm") {
    baseSteps.push({ title: "WinRM Config", icon: "mdi-windows" });
  } else {
    baseSteps.push({ title: "Agent Config", icon: "mdi-robot-outline" });
  }

  baseSteps.push(
    { title: "Test", icon: "mdi-connection" },
    { title: "Finish", icon: "mdi-check-circle-outline" },
  );

  return baseSteps;
});

const pollingIntervals = [
  { title: "1 second", value: 1 },
  { title: "5 seconds", value: 5 },
  { title: "10 seconds", value: 10 },
  { title: "30 seconds", value: 30 },
  { title: "1 minute", value: 60 },
  { title: "5 minutes", value: 300 },
];

const currentPort = computed({
  get: () => {
    if (form.connection_type === "snmp") return form.snmp_port;
    if (form.connection_type === "winrm") return form.winrm_port;
    return form.agent_port;
  },
  set: (val) => {
    if (form.connection_type === "snmp") {
      form.snmp_port = val;
    } else if (form.connection_type === "winrm") {
      form.winrm_port = val;
    } else {
      form.agent_port = val;
    }
  },
});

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

      if (device.customOids) {
        form.custom_oids = device.customOids.map((c) => ({
          name: c.name,
          oid: c.oid,
          unit: c.unit,
        }));
      }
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

const addCustomMetric = () => {
  form.custom_oids.push({ name: "", oid: "", unit: "" });
};

const removeCustomMetric = (index) => {
  form.custom_oids.splice(index, 1);
};
</script>

<template>
  <div class="edit-device-page">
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

    <div v-else class="wizard-container">
      <v-row>
        <!-- Sidebar Navigation -->
        <v-col cols="12" md="4" lg="3">
          <v-card class="wizard-sidebar py-6" flat border>
            <div class="px-6 mb-8">
              <h2 class="text-h6 font-weight-bold mb-1">Update Config</h2>
              <p class="text-caption text-medium-emphasis">
                Modify settings for this device
              </p>
            </div>

            <div class="step-list">
              <div
                v-for="(s, index) in steps"
                :key="index"
                class="step-item px-6 py-4 d-flex align-center"
                :class="{
                  'step-active': step === index + 1,
                  'step-completed': step > index + 1,
                  'step-pending': step < index + 1,
                }"
                @click="index + 1 < step ? (step = index + 1) : null"
              >
                <div class="step-indicator me-4">
                  <v-icon v-if="step > index + 1" size="small" color="white"
                    >mdi-check</v-icon
                  >
                  <span v-else>{{ index + 1 }}</span>
                </div>
                <div class="step-content">
                  <div class="step-title text-body-2 font-weight-bold">
                    {{ s.title }}
                  </div>
                  <v-icon class="step-icon-mobile d-md-none" size="small">{{
                    s.icon
                  }}</v-icon>
                </div>
              </div>
            </div>

            <v-divider class="my-6 mx-6" />

            <div class="px-6">
              <div class="d-flex align-center mb-2">
                <v-icon color="primary" size="small" class="me-2"
                  >mdi-shield-check-outline</v-icon
                >
                <span class="text-caption font-weight-bold"
                  >Secure Updates</span
                >
              </div>
              <p class="text-caption text-medium-emphasis">
                Sensitive credentials are never exposed in plain text.
              </p>
            </div>
          </v-card>
        </v-col>

        <!-- Main Form Area -->
        <v-col cols="12" md="8" lg="9">
          <v-card class="wizard-content py-8 px-8" flat border>
            <v-window v-model="step">
              <!-- Step 1: Basic Info -->
              <v-window-item :value="1">
                <div class="step-header mb-8">
                  <h3 class="text-h5 font-weight-bold mb-2">
                    Basic Information
                  </h3>
                  <p class="text-body-2 text-medium-emphasis">
                    Update identifying information and protocol.
                  </p>
                </div>

                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Device Name"
                      placeholder="e.g. Core Switch 01 or Windows Server DB"
                      variant="outlined"
                      bg-color="surface"
                      persistent-placeholder
                      :error-messages="errors.name"
                    />
                  </v-col>

                  <v-col cols="12">
                    <label
                      class="text-subtitle-2 font-weight-bold mb-2 d-block text-medium-emphasis"
                      >Connection Protocol</label
                    >
                    <v-item-group v-model="form.connection_type" mandatory>
                      <v-row dense>
                        <v-col cols="12" sm="6">
                          <v-item
                            v-slot:default="{ isSelected, toggle }"
                            value="snmp"
                          >
                            <v-card
                              :color="isSelected ? 'primary' : 'surface'"
                              :variant="isSelected ? 'flat' : 'outlined'"
                              class="protocol-card pa-4 py-8 text-center cursor-pointer h-100"
                              @click="toggle"
                            >
                              <v-icon
                                :color="isSelected ? 'white' : 'primary'"
                                size="32"
                                class="mb-3"
                                >mdi-network-outline</v-icon
                              >
                              <div
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-high-emphasis'
                                "
                                class="font-weight-bold text-h6"
                              >
                                SNMP
                              </div>
                              <p
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-medium-emphasis'
                                "
                                class="text-caption mt-2"
                              >
                                Standard monitoring for network devices and
                                Linux servers.
                              </p>
                            </v-card>
                          </v-item>
                        </v-col>
                        <v-col cols="12" sm="4">
                          <v-item
                            v-slot:default="{ isSelected, toggle }"
                            value="winrm"
                          >
                            <v-card
                              :color="isSelected ? 'primary' : 'surface'"
                              :variant="isSelected ? 'flat' : 'outlined'"
                              class="protocol-card pa-4 py-8 text-center cursor-pointer h-100"
                              @click="toggle"
                            >
                              <v-icon
                                :color="isSelected ? 'white' : 'primary'"
                                size="32"
                                class="mb-3"
                                >mdi-windows</v-icon
                              >
                              <div
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-high-emphasis'
                                "
                                class="font-weight-bold text-h6"
                              >
                                WinRM
                              </div>
                              <p
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-medium-emphasis'
                                "
                                class="text-caption mt-2"
                              >
                                Remote management specifically designed for
                                Windows systems.
                              </p>
                            </v-card>
                          </v-item>
                        </v-col>
                        <v-col cols="12" sm="4">
                          <v-item
                            v-slot:default="{ isSelected, toggle }"
                            value="local_agent"
                          >
                            <v-card
                              :color="isSelected ? 'primary' : 'surface'"
                              :variant="isSelected ? 'flat' : 'outlined'"
                              class="protocol-card pa-4 py-8 text-center cursor-pointer h-100"
                              @click="toggle"
                            >
                              <v-icon
                                :color="isSelected ? 'white' : 'primary'"
                                size="32"
                                class="mb-3"
                                >mdi-robot-outline</v-icon
                              >
                              <div
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-high-emphasis'
                                "
                                class="font-weight-bold text-h6"
                              >
                                Local Agent
                              </div>
                              <p
                                :class="
                                  isSelected
                                    ? 'text-white'
                                    : 'text-medium-emphasis'
                                "
                                class="text-caption mt-2"
                              >
                                Lightweight Node.js agent for deep OS metrics
                                and real-time monitoring.
                              </p>
                            </v-card>
                          </v-item>
                        </v-col>
                      </v-row>
                    </v-item-group>
                  </v-col>

                  <v-col cols="12" sm="8">
                    <v-text-field
                      v-model="form.ip_address"
                      label="IP Address / Hostname"
                      placeholder="e.g. 192.168.1.100"
                      variant="outlined"
                      bg-color="surface"
                      :error-messages="errors.ip_address"
                    />
                  </v-col>

                  <v-col cols="12" sm="4">
                    <v-text-field
                      v-model.number="currentPort"
                      label="Port"
                      type="number"
                      variant="outlined"
                      bg-color="surface"
                      :placeholder="
                        form.connection_type === 'snmp'
                          ? '161'
                          : form.connection_type === 'winrm'
                            ? '5985'
                            : '3001'
                      "
                    />
                  </v-col>

                  <v-col cols="12">
                    <v-select
                      v-model="form.device_group_id"
                      label="Device Group"
                      :items="groups"
                      item-title="name"
                      item-value="id"
                      variant="outlined"
                      bg-color="surface"
                      clearable
                      prepend-inner-icon="mdi-folder-outline"
                    />
                  </v-col>
                </v-row>
              </v-window-item>

              <!-- Step 2: Protocol Config -->
              <v-window-item :value="2">
                <!-- SNMP VERSION -->
                <template v-if="form.connection_type === 'snmp'">
                  <div class="step-header mb-8">
                    <h3 class="text-h5 font-weight-bold mb-2">
                      SNMP Configuration
                    </h3>
                    <p class="text-body-2 text-medium-emphasis">
                      Modify authentication for SNMP monitoring.
                    </p>
                  </div>

                  <v-select
                    v-model="form.snmp_version"
                    label="SNMP Version"
                    :items="[1, 2, 3]"
                    variant="outlined"
                    bg-color="surface"
                    class="mb-4"
                  />

                  <div v-if="form.snmp_version < 3" class="mb-4">
                    <v-text-field
                      v-model="form.snmp_community"
                      label="Community String"
                      variant="outlined"
                      bg-color="surface"
                      placeholder="e.g. public"
                      hint="Commonly 'public' for read-only access"
                      persistent-hint
                    />
                  </div>

                  <div v-else>
                    <v-row>
                      <v-col cols="12">
                        <v-text-field
                          v-model="form.snmp_username"
                          label="Username"
                          variant="outlined"
                          bg-color="surface"
                        />
                      </v-col>
                      <v-col cols="12">
                        <v-select
                          v-model="form.snmp_security_level"
                          label="Security Level"
                          :items="['noAuthNoPriv', 'authNoPriv', 'authPriv']"
                          variant="outlined"
                          bg-color="surface"
                        />
                      </v-col>
                    </v-row>

                    <v-expand-transition>
                      <v-row v-if="form.snmp_security_level !== 'noAuthNoPriv'">
                        <v-col cols="12" sm="6">
                          <v-select
                            v-slot:selection="{ item }"
                            v-model="form.snmp_auth_protocol"
                            label="Auth Protocol"
                            :items="['MD5', 'SHA']"
                            variant="outlined"
                            bg-color="surface"
                          />
                        </v-col>
                        <v-col cols="12" sm="6">
                          <v-text-field
                            v-model="form.snmp_auth_password"
                            label="Auth Password"
                            type="password"
                            variant="outlined"
                            bg-color="surface"
                          />
                        </v-col>
                      </v-row>
                    </v-expand-transition>

                    <v-expand-transition>
                      <v-row v-if="form.snmp_security_level === 'authPriv'">
                        <v-col cols="12" sm="6">
                          <v-select
                            v-model="form.snmp_priv_protocol"
                            label="Privacy Protocol"
                            :items="['DES', 'AES']"
                            variant="outlined"
                            bg-color="surface"
                          />
                        </v-col>
                        <v-col cols="12" sm="6">
                          <v-text-field
                            v-model="form.snmp_priv_password"
                            label="Privacy Password"
                            type="password"
                            variant="outlined"
                            bg-color="surface"
                          />
                        </v-col>
                      </v-row>
                    </v-expand-transition>
                  </div>
                </template>

                <!-- WINRM CONFIG -->
                <template v-else-if="form.connection_type === 'winrm'">
                  <div class="step-header mb-8">
                    <h3 class="text-h5 font-weight-bold mb-2">
                      WinRM Configuration
                    </h3>
                    <p class="text-body-2 text-medium-emphasis">
                      Configure credentials for Windows Remote Management.
                    </p>
                  </div>

                  <v-row>
                    <v-col cols="12" sm="8">
                      <v-text-field
                        v-model.number="form.winrm_port"
                        label="WinRM Port"
                        type="number"
                        variant="outlined"
                        bg-color="surface"
                        hint="5985 for HTTP, 5986 for HTTPS"
                        persistent-hint
                      />
                    </v-col>
                    <v-col cols="12" sm="4" class="d-flex align-center">
                      <v-switch
                        v-model="form.winrm_use_https"
                        label="Use HTTPS"
                        color="primary"
                        hide-details
                      />
                    </v-col>
                  </v-row>

                  <v-text-field
                    v-model="form.winrm_username"
                    label="Username"
                    placeholder="Administrator or DOMAIN\User"
                    variant="outlined"
                    bg-color="surface"
                    class="mt-4"
                    prepend-inner-icon="mdi-account"
                  />

                  <v-text-field
                    v-model="form.winrm_password"
                    label="Password"
                    type="password"
                    variant="outlined"
                    bg-color="surface"
                    prepend-inner-icon="mdi-lock"
                    hint="Leave blank to keep current password"
                    persistent-hint
                  />

                  <v-expand-transition>
                    <v-switch
                      v-if="form.winrm_use_https"
                      v-model="form.winrm_verify_ssl"
                      label="Verify SSL Certificate"
                      color="primary"
                      class="mt-2"
                    />
                  </v-expand-transition>
                </template>

                <!-- LOCAL AGENT CONFIG -->
                <template v-else-if="form.connection_type === 'local_agent'">
                  <div class="step-header mb-8">
                    <h3 class="text-h5 font-weight-bold mb-2">
                      Local Agent Configuration
                    </h3>
                    <p class="text-body-2 text-medium-emphasis">
                      Update connection details for the monitoring agent.
                    </p>
                  </div>

                  <v-row>
                    <v-col cols="12" sm="8">
                      <v-text-field
                        v-model.number="form.agent_port"
                        label="Agent Port"
                        type="number"
                        variant="outlined"
                        bg-color="surface"
                        hint="Default is 3001"
                        persistent-hint
                      />
                    </v-col>
                    <v-col cols="12" sm="4" class="d-flex align-center">
                      <v-switch
                        v-model="form.agent_use_https"
                        label="Use HTTPS"
                        color="primary"
                        hide-details
                      />
                    </v-col>
                  </v-row>

                  <v-text-field
                    v-model="form.agent_token"
                    label="Access Token"
                    placeholder="Enter the secure token"
                    variant="outlined"
                    bg-color="surface"
                    class="mt-4"
                    prepend-inner-icon="mdi-key-variant"
                    hint="Leave blank to keep current token"
                    persistent-hint
                  />
                </template>
              </v-window-item>

              <!-- Step 3: Test Connection -->
              <v-window-item :value="3">
                <div class="step-header mb-8">
                  <h3 class="text-h5 font-weight-bold mb-2">
                    Verify Connectivity
                  </h3>
                  <p class="text-body-2 text-medium-emphasis">
                    Test if the updated settings allow a successful connection.
                  </p>
                </div>

                <div
                  class="test-panel py-12 px-6 rounded-lg text-center bg-surface-variant-light"
                >
                  <div
                    v-if="!testing && !testResult"
                    class="test-initial animate__animated animate__fadeIn"
                  >
                    <v-avatar color="primary-lighten-5" size="100" class="mb-6">
                      <v-icon size="48" color="primary">mdi-lan-connect</v-icon>
                    </v-avatar>
                    <h4 class="text-h6 font-weight-bold mb-4">
                      Validate Changes
                    </h4>
                    <p
                      class="text-body-2 text-medium-emphasis mb-8 max-width-400 mx-auto"
                    >
                      Running a test ensures your device remains reachable after
                      saving.
                    </p>
                    <v-btn
                      color="primary"
                      size="x-large"
                      elevation="2"
                      rounded="pill"
                      @click="testConnection"
                      :loading="testing"
                      prepend-icon="mdi-play"
                    >
                      Initialize Connection Test
                    </v-btn>
                  </div>

                  <div
                    v-else-if="testing"
                    class="test-loading animate__animated animate__fadeIn"
                  >
                    <v-progress-circular
                      indeterminate
                      color="primary"
                      size="100"
                      width="6"
                      class="mb-6"
                    >
                      <v-icon size="48">mdi-access-point</v-icon>
                    </v-progress-circular>
                    <h4 class="text-h6 font-weight-bold mb-2">
                      Testing Connection
                    </h4>
                    <p class="text-body-2 text-medium-emphasis">
                      Pinging {{ form.ip_address }} and testing protocol
                      authentication...
                    </p>
                  </div>

                  <div
                    v-else-if="testResult"
                    class="test-finished animate__animated animate__zoomIn"
                  >
                    <v-avatar
                      :color="testResult.success ? 'success' : 'error'"
                      size="100"
                      class="mb-6 elevation-3"
                    >
                      <v-icon size="64" color="white">{{
                        testResult.success
                          ? "mdi-check-bold"
                          : "mdi-close-thick"
                      }}</v-icon>
                    </v-avatar>
                    <h4 class="text-h5 font-weight-bold mb-2">
                      {{
                        testResult.success ? "Success!" : "Connection Failed"
                      }}
                    </h4>
                    <v-alert
                      :type="testResult.success ? 'success' : 'error'"
                      variant="tonal"
                      class="mt-6 mx-auto"
                      border="start"
                      style="max-width: 500px"
                    >
                      {{ testResult.message }}
                    </v-alert>

                    <v-btn
                      variant="text"
                      color="primary"
                      class="mt-6"
                      @click="testConnection"
                      prepend-icon="mdi-refresh"
                    >
                      Try Again
                    </v-btn>
                  </div>
                </div>
              </v-window-item>

              <!-- Step 4: Finish -->
              <v-window-item :value="4">
                <div class="step-header mb-8">
                  <h3 class="text-h5 font-weight-bold mb-2">Final Details</h3>
                  <p class="text-body-2 text-medium-emphasis">
                    Update monitoring intervals or add administrative notes.
                  </p>
                </div>

                <v-row>
                  <v-col cols="12">
                    <v-select
                      v-model="form.polling_interval"
                      label="Polling Interval"
                      :items="pollingIntervals"
                      item-title="title"
                      item-value="value"
                      variant="outlined"
                      bg-color="surface"
                      prepend-inner-icon="mdi-timer-outline"
                      hint="How often the system will fetch data from this device."
                      persistent-hint
                    />
                  </v-col>

                  <v-col cols="12">
                    <div class="d-flex align-center justify-space-between mb-4">
                      <h4 class="text-subtitle-1 font-weight-bold">
                        Custom Metrics
                      </h4>
                      <v-btn
                        variant="tonal"
                        size="small"
                        color="primary"
                        prepend-icon="mdi-plus"
                        @click="addCustomMetric"
                        >Add Metric</v-btn
                      >
                    </div>

                    <div
                      v-if="form.custom_oids.length === 0"
                      class="text-center pa-4 bg-surface rounded-lg border border-dashed mb-4"
                    >
                      <p class="text-caption text-medium-emphasis">
                        No custom metrics defined. Add one if you need to
                        monitor a specific
                        {{
                          form.connection_type === "snmp"
                            ? "OID"
                            : form.connection_type === "local_agent"
                              ? "Shell command"
                              : "PowerShell command"
                        }}.
                      </p>
                    </div>

                    <v-row
                      v-for="(custom, index) in form.custom_oids"
                      :key="index"
                      dense
                      class="mb-4"
                    >
                      <v-col cols="12" sm="4">
                        <v-text-field
                          v-model="custom.name"
                          label="Metric Name"
                          placeholder="e.g. Printer Status"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </v-col>
                      <v-col cols="12" sm="5">
                        <v-text-field
                          v-model="custom.oid"
                          :label="
                            form.connection_type === 'snmp'
                              ? 'OID'
                              : form.connection_type === 'local_agent'
                                ? 'Shell Command'
                                : 'PS Command'
                          "
                          :placeholder="
                            form.connection_type === 'snmp'
                              ? '.1.3.6...'
                              : form.connection_type === 'local_agent'
                                ? 'echo 1'
                                : '(Get-Process).Count'
                          "
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </v-col>
                      <v-col cols="12" sm="2">
                        <v-text-field
                          v-model="custom.unit"
                          label="Unit"
                          placeholder="e.g. %"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </v-col>
                      <v-col cols="12" sm="1" class="d-flex align-center">
                        <v-btn
                          icon
                          variant="text"
                          color="error"
                          @click="removeCustomMetric(index)"
                        >
                          <v-icon>mdi-delete-outline</v-icon>
                        </v-btn>
                      </v-col>
                    </v-row>
                  </v-col>

                  <v-col cols="12">
                    <v-textarea
                      v-model="form.notes"
                      label="Administrative Notes"
                      rows="5"
                      variant="outlined"
                      bg-color="surface"
                      placeholder="Add information about the device purpose, location, or owner."
                      counter
                      maxlength="1000"
                    />
                  </v-col>
                </v-row>
              </v-window-item>
            </v-window>

            <!-- Navigation Buttons -->
            <div class="wizard-actions d-flex align-center mt-12 pt-6 border-t">
              <v-btn
                v-if="step > 1"
                variant="outlined"
                size="large"
                prepend-icon="mdi-arrow-left"
                @click="step--"
                class="px-6"
              >
                Back
              </v-btn>
              <v-spacer />
              <v-btn
                v-if="step < 4"
                color="primary"
                size="large"
                append-icon="mdi-arrow-right"
                elevation="2"
                @click="step++"
                class="px-10"
              >
                Continue
              </v-btn>
              <v-btn
                v-else
                color="success"
                size="large"
                elevation="4"
                :loading="processing"
                @click="submit"
                prepend-icon="mdi-cloud-upload-outline"
                class="px-10"
              >
                Save Changes
              </v-btn>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </div>
  </div>
</template>

<style scoped>
.edit-device-page {
  max-width: 1400px;
  margin: 0 auto;
}

.wizard-container {
  min-height: 600px;
}

.wizard-sidebar {
  height: 100%;
  border-radius: 16px;
  background: linear-gradient(135deg, #ffffff 0%, #f9f9fb 100%);
}

.wizard-content {
  border-radius: 16px;
  min-height: 650px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05) !important;
}

.step-item {
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
}

.step-indicator {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: bold;
  font-size: 14px;
  border: 2px solid #e0e0e0;
  color: #9e9e9e;
  transition: all 0.3s ease;
}

.step-active .step-indicator {
  background-color: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  color: white;
  box-shadow: 0 0 15px rgba(var(--v-theme-primary), 0.3);
}

.step-completed .step-indicator {
  background-color: rgb(var(--v-theme-success));
  border-color: rgb(var(--v-theme-success));
  color: white;
}

.step-active {
  background-color: rgba(var(--v-theme-primary), 0.05);
}

.step-active::after {
  content: "";
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 60%;
  background-color: rgb(var(--v-theme-primary));
  border-radius: 4px 0 0 4px;
}

.protocol-card {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.protocol-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.08) !important;
}

.test-panel {
  border: 2px dashed #e0e6ed;
  background-color: #f8fafc;
}

.max-width-400 {
  max-width: 400px;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.animate__animated {
  animation-duration: 0.5s;
}

.v-window-item {
  transition: transform 0.4s ease-in-out;
}
</style>

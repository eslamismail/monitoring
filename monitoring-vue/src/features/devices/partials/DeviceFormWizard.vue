<script setup>
import { useAuthStore } from "@stores/auth";
const authStore = useAuthStore();
const props = defineProps({
  step: { type: Number, required: true },
  steps: { type: Array, required: true },
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) },
  groups: { type: Array, default: () => [] },
  currentPort: { type: Number, default: 161 },
  pollingIntervals: { type: Array, required: true },
  testing: { type: Boolean, default: false },
  testResult: { type: Object, default: null },
  processing: { type: Boolean, default: false },
  sidebarTitle: { type: String, default: "Configuration" },
  sidebarSubtitle: {
    type: String,
    default: "Complete the steps to configure your device",
  },
  sidebarBadgeLabel: { type: String, default: "End-to-End Encryption" },
  sidebarBadgeText: {
    type: String,
    default: "Your connection details are encrypted and stored securely.",
  },
  submitLabel: { type: String, default: "Save Device" },
});

const emit = defineEmits([
  "update:step",
  "update:currentPort",
  "testConnection",
  "submit",
  "addCustomMetric",
  "removeCustomMetric",
  "addDatabase",
  "removeDatabase",
]);

const setStep = (val) => emit("update:step", val);
const setPort = (val) => emit("update:currentPort", val);
</script>

<template>
  <div class="wizard-container">
    <v-row>
      <!-- Sidebar Navigation -->
      <v-col cols="12" md="4" lg="3">
        <v-card class="wizard-sidebar py-6" flat border>
          <div class="px-6 mb-8">
            <h2 class="text-h6 font-weight-bold mb-1">
              {{ sidebarTitle }}
            </h2>
            <p class="text-caption text-medium-emphasis">
              {{ sidebarSubtitle }}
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
              @click="index + 1 < step ? setStep(index + 1) : null"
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
              <span class="text-caption font-weight-bold">{{
                sidebarBadgeLabel
              }}</span>
            </div>
            <p class="text-caption text-medium-emphasis">
              {{ sidebarBadgeText }}
            </p>
          </div>
        </v-card>
      </v-col>

      <!-- Main Form Area -->
      <v-col cols="12" md="8" lg="9">
        <v-card class="wizard-content py-8 px-8" flat border>
          <!-- General/Validation Errors Display -->
          <v-alert
            v-if="errors && errors.general"
            type="error"
            variant="tonal"
            class="mb-6 animate__animated animate__fadeIn"
            closable
          >
            {{ errors.general }}
          </v-alert>
          <v-alert
            v-else-if="errors && Object.keys(errors).length > 0"
            type="error"
            variant="tonal"
            class="mb-6 animate__animated animate__fadeIn"
            closable
          >
            <div class="text-subtitle-2 font-weight-bold">
              Form Validation Failed
            </div>
            <p class="text-caption mb-0">
              Please correct the errors in the configuration steps before
              submitting.
            </p>
          </v-alert>

          <v-window :model-value="step">
            <!-- Step 1: Basic Info -->
            <v-window-item :value="1">
              <div class="step-header mb-8">
                <h3 class="text-h5 font-weight-bold mb-2">Basic Information</h3>
                <p class="text-body-2 text-medium-emphasis">
                  Tell us about the device you want to monitor.
                </p>
              </div>

              <v-row>
                <v-col cols="12">
                  <v-text-field
                    :model-value="form.name"
                    @update:model-value="form.name = $event"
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
                  <v-item-group
                    :model-value="form.connection_type"
                    @update:model-value="form.connection_type = $event"
                    mandatory
                  >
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
                                isSelected ? 'text-white' : 'text-high-emphasis'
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
                              Standard monitoring for network devices and Linux
                              servers.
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
                                isSelected ? 'text-white' : 'text-high-emphasis'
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
                                isSelected ? 'text-white' : 'text-high-emphasis'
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
                              Lightweight Node.js agent for deep OS metrics and
                              real-time monitoring.
                            </p>
                          </v-card>
                        </v-item>
                      </v-col>
                    </v-row>
                  </v-item-group>
                </v-col>

                <v-col cols="12" sm="8">
                  <v-text-field
                    :model-value="form.ip_address"
                    @update:model-value="form.ip_address = $event"
                    label="IP Address / Hostname"
                    placeholder="e.g. 192.168.1.100"
                    variant="outlined"
                    bg-color="surface"
                    :error-messages="errors.ip_address"
                  />
                </v-col>

                <v-col cols="12" sm="4">
                  <v-text-field
                    :model-value="currentPort"
                    @update:model-value="setPort(Number($event))"
                    label="Port"
                    type="number"
                    variant="outlined"
                    bg-color="surface"
                    :error-messages="
                      errors.snmp_port || errors.winrm_port || errors.agent_port
                    "
                    :placeholder="
                      form.connection_type === 'snmp'
                        ? '161'
                        : form.connection_type === 'winrm'
                          ? '5985'
                          : '3001'
                    "
                  />
                </v-col>

                <v-col
                  cols="12"
                  v-if="['local_agent', 'winrm'].includes(form.connection_type)"
                >
                  <v-card
                    variant="outlined"
                    class="pa-0 bg-surface overflow-hidden"
                  >
                    <div
                      class="pa-4 d-flex align-center justify-space-between"
                      :class="form.db_monitor ? 'bg-primary-lighten-5' : ''"
                    >
                      <div class="d-flex align-center">
                        <v-icon color="primary" class="mr-4" size="32">
                          mdi-database-eye
                        </v-icon>
                        <div>
                          <div class="text-subtitle-1 font-weight-bold">
                            Database Performance Monitoring
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            Deep visibility into MySQL, MariaDB & MSSQL
                            internals
                          </div>
                        </div>
                      </div>
                      <v-switch
                        v-model="form.db_monitor"
                        :true-value="true"
                        :false-value="false"
                        color="primary"
                        hide-details
                        :disabled="!authStore.hasFeature('Database')"
                      />
                    </div>
                    <v-alert
                      v-if="!authStore.hasFeature('Database')"
                      type="warning"
                      variant="tonal"
                      density="compact"
                      class="mx-4 mb-4"
                    >
                      Upgrade to unlock database monitoring.
                    </v-alert>
                    <v-divider v-if="form.db_monitor" />
                    <v-expand-transition>
                      <div
                        v-if="form.db_monitor"
                        class="pa-4 bg-grey-lighten-5"
                      >
                        <v-row dense>
                          <v-col
                            cols="6"
                            sm="3"
                            v-for="feature in [
                              'Connections',
                              'Threads',
                              'Throughput',
                              'Replication',
                            ]"
                            :key="feature"
                          >
                            <div class="d-flex align-center">
                              <v-icon size="16" color="success" class="mr-2">
                                mdi-check-circle-outline
                              </v-icon>
                              <span class="text-caption">{{ feature }}</span>
                            </div>
                          </v-col>
                        </v-row>
                      </div>
                    </v-expand-transition>
                  </v-card>

                  <!-- Docker Monitoring Toggle -->
                  <v-card
                    variant="outlined"
                    rounded="xl"
                    class="mb-4 overflow-hidden border-opacity-25"
                  >
                    <div
                      class="pa-4 d-flex align-center justify-space-between"
                      :class="form.has_docker ? 'bg-info-lighten-5' : ''"
                    >
                      <div class="d-flex align-center">
                        <v-icon color="info" class="mr-4" size="32">
                          mdi-docker
                        </v-icon>
                        <div>
                          <div class="text-subtitle-1 font-weight-bold">
                            Docker Performance Monitoring
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            Monitor containers, resource usage, and lifecycle
                          </div>
                        </div>
                      </div>
                      <v-switch
                        v-model="form.has_docker"
                        :true-value="true"
                        :false-value="false"
                        color="info"
                        hide-details
                        :disabled="!authStore.hasFeature('Docker')"
                      />
                    </div>
                    <v-alert
                      v-if="!authStore.hasFeature('Docker')"
                      type="warning"
                      variant="tonal"
                      density="compact"
                      class="mx-4 mb-4"
                    >
                      Upgrade to unlock Docker monitoring.
                    </v-alert>
                    <v-divider v-if="form.has_docker" />
                    <v-expand-transition>
                      <div
                        v-if="form.has_docker"
                        class="pa-4 bg-grey-lighten-5"
                      >
                        <v-row dense>
                          <v-col
                            cols="6"
                            sm="4"
                            v-for="feature in [
                              'Containers Status',
                              'Realtime CPU/Mem',
                              'Live Logs',
                            ]"
                            :key="feature"
                          >
                            <div class="d-flex align-center">
                              <v-icon size="16" color="success" class="mr-2">
                                mdi-check-circle-outline
                              </v-icon>
                              <span class="text-caption">{{ feature }}</span>
                            </div>
                          </v-col>
                        </v-row>
                      </div>
                    </v-expand-transition>
                  </v-card>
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
                    Configure authentication for SNMP monitoring.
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
                      :error-messages="errors.winrm_port"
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
                    Configure connection details for the monitoring agent.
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
                      :error-messages="errors.agent_port"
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
                  hint="Token must match the AUTH_TOKEN in agent .env"
                  persistent-hint
                />
              </template>
            </v-window-item>

            <!-- Step 3: Database Config (Conditional) -->
            <v-window-item :value="form.db_monitor ? 3 : -1">
              <div class="step-header mb-8">
                <div class="d-flex align-center mb-2">
                  <v-avatar color="primary" size="40" class="mr-4">
                    <v-icon color="white">mdi-database-cog</v-icon>
                  </v-avatar>
                  <div>
                    <h3 class="text-h5 font-weight-bold">
                      Database Configuration
                    </h3>
                    <p class="text-body-2 text-medium-emphasis">
                      Configure one or more database servers to monitor on this
                      device.
                    </p>
                  </div>
                </div>
              </div>

              <v-alert
                type="info"
                variant="tonal"
                class="mb-6"
                border="start"
                density="compact"
              >
                <template v-slot:prepend>
                  <v-icon color="primary">mdi-information-outline</v-icon>
                </template>
                Only <strong>MySQL, MariaDB & SQL Server</strong> are supported.
                Oracle and PostgreSQL support is planned for a future release.
              </v-alert>

              <!-- Database entries list -->
              <div
                v-for="(db, index) in form.databases"
                :key="index"
                class="mb-5"
              >
                <v-card variant="outlined" class="pa-5 bg-surface">
                  <div class="d-flex justify-space-between align-center mb-4">
                    <div class="d-flex align-center flex-grow-1 mr-4">
                      <v-icon color="primary" class="mr-3" size="24"
                        >mdi-database</v-icon
                      >
                      <v-text-field
                        v-model="db.label"
                        label="Database Label"
                        placeholder="e.g. Production MySQL"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                        hide-details
                        class="flex-grow-1"
                      />
                    </div>
                    <div class="d-flex align-center">
                      <v-switch
                        v-model="db.is_active"
                        :true-value="true"
                        :false-value="false"
                        color="success"
                        hide-details
                        density="compact"
                        class="mr-2"
                      />
                      <v-btn
                        icon="mdi-delete-outline"
                        color="error"
                        variant="text"
                        size="small"
                        @click="emit('removeDatabase', index)"
                      />
                    </div>
                  </div>

                  <v-chip
                    v-if="!db.is_active"
                    color="warning"
                    variant="tonal"
                    size="small"
                    class="mb-3"
                    prepend-icon="mdi-pause-circle-outline"
                  >
                    Monitoring paused — activate to start collecting
                  </v-chip>

                  <v-row dense>
                    <v-col cols="12" sm="6">
                      <v-select
                        v-model="db.db_type"
                        label="Database Type"
                        :items="[
                          { title: 'MySQL', value: 'mysql' },
                          { title: 'MariaDB', value: 'mariadb' },
                          { title: 'SQL Server (MSSQL)', value: 'mssql' },
                        ]"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                      />
                    </v-col>
                    <v-col cols="12" sm="6">
                      <v-text-field
                        v-model="db.db_host"
                        label="Database Host"
                        placeholder="127.0.0.1"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                        prepend-inner-icon="mdi-ip-network-outline"
                      />
                    </v-col>
                    <v-col cols="12" sm="4">
                      <v-text-field
                        v-model.number="db.db_port"
                        label="Port"
                        type="number"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                      />
                    </v-col>
                    <v-col cols="12" sm="4">
                      <v-text-field
                        v-model="db.db_username"
                        label="Username"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                        prepend-inner-icon="mdi-account-circle-outline"
                      />
                    </v-col>
                    <v-col cols="12" sm="4">
                      <v-text-field
                        v-model="db.db_password"
                        label="Password"
                        type="password"
                        variant="outlined"
                        bg-color="surface"
                        density="compact"
                        prepend-inner-icon="mdi-lock-outline"
                      />
                    </v-col>
                  </v-row>
                </v-card>
              </div>

              <!-- Add Database Button -->
              <v-btn
                @click="emit('addDatabase')"
                prepend-icon="mdi-plus-circle-outline"
                color="primary"
                variant="tonal"
                block
                size="large"
                class="mt-2"
              >
                Add Database Server
              </v-btn>
            </v-window-item>

            <!-- Step 3/4: Test Connection -->
            <v-window-item :value="form.db_monitor ? 4 : 3">
              <div class="step-header mb-8">
                <h3 class="text-h5 font-weight-bold mb-2">
                  Verify Connectivity
                </h3>
                <p class="text-body-2 text-medium-emphasis">
                  Let's check if we can reach your device with the provided
                  settings.
                </p>
              </div>

              <div
                class="test-panel py-12 px-6 rounded-lg text-center bg-surface-light"
              >
                <div
                  v-if="!testing && !testResult"
                  class="test-initial animate__animated animate__fadeIn"
                >
                  <v-avatar color="primary-lighten-5" size="100" class="mb-6">
                    <v-icon size="48" color="primary">mdi-lan-connect</v-icon>
                  </v-avatar>
                  <h4 class="text-h6 font-weight-bold mb-4">Ready to Test</h4>
                  <p
                    class="text-body-2 text-medium-emphasis mb-8 max-width-400 mx-auto"
                  >
                    Running a test helps ensure that your monitoring will work
                    as expected once saved.
                  </p>
                  <v-btn
                    color="primary"
                    size="x-large"
                    elevation="2"
                    rounded="pill"
                    @click="emit('testConnection')"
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
                      testResult.success ? "mdi-check-bold" : "mdi-close-thick"
                    }}</v-icon>
                  </v-avatar>
                  <h4 class="text-h5 font-weight-bold mb-2">
                    {{ testResult.success ? "Success!" : "Connection Failed" }}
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

                  <div
                    v-if="testResult.db_status || testResult.docker_available"
                    class="mt-4 d-flex justify-center flex-wrap gap-2"
                  >
                    <v-chip
                      v-if="testResult.db_status"
                      :color="
                        testResult.db_status === 'Connected' ||
                        testResult.db_status === 'Enabled'
                          ? 'success'
                          : 'warning'
                      "
                      variant="flat"
                      class="px-4"
                    >
                      <v-icon start icon="mdi-database" />
                      Database: {{ testResult.db_status }}
                    </v-chip>

                    <v-chip
                      v-if="testResult.docker_available"
                      color="info"
                      variant="flat"
                      class="px-4"
                    >
                      <v-icon start icon="mdi-docker" />
                      Docker Engine Found
                    </v-chip>
                  </div>

                  <v-btn
                    variant="text"
                    color="primary"
                    class="mt-6"
                    @click="emit('testConnection')"
                    prepend-icon="mdi-refresh"
                  >
                    Try Again
                  </v-btn>
                </div>
              </div>
            </v-window-item>

            <!-- Step 4/5: Finish -->
            <v-window-item :value="form.db_monitor ? 5 : 4">
              <div class="step-header mb-8">
                <h3 class="text-h5 font-weight-bold mb-2">Final Details</h3>
                <p class="text-body-2 text-medium-emphasis">
                  Configure monitoring intervals and add any additional notes.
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
                      :disabled="!authStore.hasFeature('Custom OIDs')"
                      @click="emit('addCustomMetric')"
                      >Add Metric</v-btn
                    >
                  </div>
                  <v-alert
                    v-if="!authStore.hasFeature('Custom OIDs')"
                    type="warning"
                    variant="tonal"
                    density="compact"
                    class="mb-4"
                  >
                    Upgrade to unlock custom metrics.
                  </v-alert>

                  <div
                    v-if="form.custom_oids.length === 0"
                    class="text-center pa-4 bg-surface rounded-lg border border-dashed mb-4"
                  >
                    <p class="text-caption text-medium-emphasis">
                      No custom metrics defined. Add one if you need to monitor
                      a specific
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
                        @click="emit('removeCustomMetric', index)"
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
              @click="setStep(step - 1)"
              class="px-6"
            >
              Back
            </v-btn>
            <v-spacer />
            <v-btn
              v-if="step < steps.length"
              color="primary"
              size="large"
              append-icon="mdi-arrow-right"
              elevation="2"
              @click="setStep(step + 1)"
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
              @click="emit('submit')"
              prepend-icon="mdi-cloud-upload-outline"
              class="px-10"
            >
              {{ submitLabel }}
            </v-btn>
          </div>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.wizard-container {
  min-height: 600px;
}

.wizard-sidebar {
  height: 100%;
  border-radius: 16px;
  background-color: rgb(var(--v-theme-surface-light));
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
  border: 2px solid rgba(var(--v-border-color), 0.12);
  color: rgba(var(--v-theme-on-surface), 0.38);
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
  border: 2px dashed rgba(var(--v-border-color), 0.12);
  background-color: rgb(var(--v-theme-surface-variant));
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

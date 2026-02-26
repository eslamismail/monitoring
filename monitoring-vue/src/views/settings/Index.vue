<script setup>
import { ref, reactive, onMounted } from "vue";
import PageHeader from "../../components/PageHeader.vue";
import axios from "../../utils/axios";
import { useSettingsStore } from "../../stores/settings";

const settingsStore = useSettingsStore();
const loading = ref(true);
const saving = ref(false);
const success = ref(false);
const error = ref("");

const form = reactive({
  polling_interval: 60,
  data_retention_days: 30,
  email_notifications: false,
  notification_email: "",
  sound_notifications: true,
  dashboard_refresh_rate: 5,
  chart_time_window: 60,
});

const defaults = { ...form };

onMounted(async () => {
  try {
    const { data } = await axios.get("/settings");
    Object.keys(form).forEach((key) => {
      if (data[key] !== undefined && data[key] !== null) {
        form[key] = data[key];
      }
    });
  } catch (err) {
    console.error("Failed to load settings:", err);
  } finally {
    loading.value = false;
  }
});

const saveSettings = async () => {
  saving.value = true;
  success.value = false;
  error.value = "";
  try {
    const { data } = await axios.put("/settings", { settings: { ...form } });
    Object.keys(form).forEach((key) => {
      if (data[key] !== undefined && data[key] !== null) {
        form[key] = data[key];
      }
    });
    // Refresh the global settings store so other views pick up new values
    await settingsStore.fetchSettings();
    success.value = true;
    setTimeout(() => (success.value = false), 4000);
  } catch (err) {
    error.value = err.response?.data?.message || "Failed to save settings.";
  } finally {
    saving.value = false;
  }
};

const resetDefaults = () => {
  Object.assign(form, defaults);
};
</script>

<template>
  <div>
    <PageHeader
      title="Settings"
      subtitle="Configure application-wide monitoring preferences"
    />

    <v-progress-linear
      v-if="loading"
      indeterminate
      color="primary"
      class="mb-4"
    />

    <template v-else>
      <!-- Success / Error Alerts -->
      <v-slide-y-transition>
        <v-alert
          v-if="success"
          type="success"
          variant="tonal"
          closable
          class="mb-4"
          @click:close="success = false"
        >
          Settings saved successfully!
        </v-alert>
      </v-slide-y-transition>

      <v-slide-y-transition>
        <v-alert
          v-if="error"
          type="error"
          variant="tonal"
          closable
          class="mb-4"
          @click:close="error = ''"
        >
          {{ error }}
        </v-alert>
      </v-slide-y-transition>

      <v-form @submit.prevent="saveSettings">
        <v-row>
          <!-- ── General Monitoring ── -->
          <v-col cols="12" lg="6">
            <v-card class="border settings-card" variant="flat">
              <v-card-item>
                <template #prepend>
                  <v-avatar
                    color="primary"
                    variant="tonal"
                    size="40"
                    rounded="lg"
                  >
                    <v-icon>mdi-cog-outline</v-icon>
                  </v-avatar>
                </template>
                <v-card-title>General Monitoring</v-card-title>
                <v-card-subtitle
                  >Core polling and data retention</v-card-subtitle
                >
              </v-card-item>

              <v-divider />

              <v-card-text class="pa-5">
                <v-text-field
                  v-model.number="form.polling_interval"
                  label="Polling Interval"
                  type="number"
                  suffix="seconds"
                  min="5"
                  max="3600"
                  hint="How often devices are polled for metrics (5–3600s)"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                  class="mb-4"
                  prepend-inner-icon="mdi-timer-outline"
                />

                <v-text-field
                  v-model.number="form.data_retention_days"
                  label="Data Retention"
                  type="number"
                  suffix="days"
                  min="1"
                  max="365"
                  hint="How long collected metrics are kept before cleanup (1–365 days)"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="mdi-database-clock-outline"
                />
              </v-card-text>
            </v-card>
          </v-col>

          <!-- ── Notifications ── -->
          <v-col cols="12" lg="6">
            <v-card class="border settings-card" variant="flat">
              <v-card-item>
                <template #prepend>
                  <v-avatar
                    color="warning"
                    variant="tonal"
                    size="40"
                    rounded="lg"
                  >
                    <v-icon>mdi-bell-outline</v-icon>
                  </v-avatar>
                </template>
                <v-card-title>Notifications</v-card-title>
                <v-card-subtitle
                  >Email and sound alert preferences</v-card-subtitle
                >
              </v-card-item>

              <v-divider />

              <v-card-text class="pa-5">
                <div class="d-flex align-center justify-space-between mb-4">
                  <div>
                    <div class="text-body-1 font-weight-medium">
                      Email Notifications
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      Receive email alerts for critical incidents
                    </div>
                  </div>
                  <v-switch
                    v-model="form.email_notifications"
                    color="primary"
                    hide-details
                    inset
                  />
                </div>

                <v-text-field
                  v-model="form.notification_email"
                  label="Notification Email"
                  type="email"
                  :disabled="!form.email_notifications"
                  hint="Where to send email alerts"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                  class="mb-4"
                  prepend-inner-icon="mdi-email-outline"
                />

                <v-divider class="mb-4" />

                <div class="d-flex align-center justify-space-between">
                  <div>
                    <div class="text-body-1 font-weight-medium">
                      Sound Notifications
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      Play an audible alert for real-time incidents
                    </div>
                  </div>
                  <v-switch
                    v-model="form.sound_notifications"
                    color="primary"
                    hide-details
                    inset
                  />
                </div>
              </v-card-text>
            </v-card>
          </v-col>

          <!-- ── Dashboard Display ── -->
          <v-col cols="12" lg="6">
            <v-card class="border settings-card" variant="flat">
              <v-card-item>
                <template #prepend>
                  <v-avatar color="info" variant="tonal" size="40" rounded="lg">
                    <v-icon>mdi-monitor-dashboard</v-icon>
                  </v-avatar>
                </template>
                <v-card-title>Dashboard Display</v-card-title>
                <v-card-subtitle
                  >Control real-time chart behavior</v-card-subtitle
                >
              </v-card-item>

              <v-divider />

              <v-card-text class="pa-5">
                <v-text-field
                  v-model.number="form.dashboard_refresh_rate"
                  label="Refresh Rate"
                  type="number"
                  suffix="seconds"
                  min="1"
                  max="60"
                  hint="How often the dashboard polls for new data (1–60s)"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                  class="mb-4"
                  prepend-inner-icon="mdi-refresh"
                />

                <v-text-field
                  v-model.number="form.chart_time_window"
                  label="Chart Time Window"
                  type="number"
                  suffix="seconds"
                  min="10"
                  max="3600"
                  hint="How much historical data charts display (10–3600s)"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                  prepend-inner-icon="mdi-chart-timeline-variant"
                />
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <!-- ── Actions ── -->
        <div class="d-flex justify-end align-center ga-3 mt-6">
          <v-btn
            variant="outlined"
            color="secondary"
            @click="resetDefaults"
            prepend-icon="mdi-restore"
          >
            Reset to Defaults
          </v-btn>
          <v-btn
            color="primary"
            type="submit"
            :loading="saving"
            prepend-icon="mdi-content-save-outline"
            size="large"
          >
            Save Settings
          </v-btn>
        </div>
      </v-form>
    </template>
  </div>
</template>

<style scoped>
.settings-card {
  transition: border-color 0.2s ease;
}
.settings-card:hover {
  border-color: rgb(var(--v-theme-primary)) !important;
}
</style>

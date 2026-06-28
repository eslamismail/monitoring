<script setup>
import { ref, reactive, onMounted, watch } from "vue";
import PageHeader from "@common/PageHeader.vue";
import { settingsService } from "@api";
import { useSettingsStore } from "@stores/settings";

const settingsStore = useSettingsStore();
const loading = ref(true);
const saving = ref(false);
const activeTab = ref("general");
const testingSmtp = ref(false);
const showSmtpPassword = ref(false);

const form = reactive({
  polling_interval: 60,
  data_retention_days: 30,
  email_notifications: false,
  notification_email: "",
  sound_notifications: true,
  dashboard_refresh_rate: 5,
  chart_time_window: 60,
  theme: "dark",
  primary_color: "#2196F3",
  secondary_color: "#424242",
  app_name: "MonitorApp",
  ai_train_interval: 24,
  display_density: "comfortable",
  smtp_host: "",
  smtp_port: 587,
  smtp_username: "",
  smtp_password: "",
  smtp_from_address: "",
  smtp_secure: false,
  light_background_color: "#f8fafc",
  light_surface_color: "#ffffff",
  dark_background_color: "#0f172a",
  dark_surface_color: "#1e293b",
  font_family: "Inter",
  border_radius: "8px",
});

const defaults = { ...form };

const primaryMenu = ref(false);
const secondaryMenu = ref(false);
const lightBgMenu = ref(false);
const lightSurfMenu = ref(false);
const darkBgMenu = ref(false);
const darkSurfMenu = ref(false);

// Live-preview design/typography changes as user edits the form
watch(
  () => [
    form.theme,
    form.primary_color,
    form.secondary_color,
    form.light_background_color,
    form.light_surface_color,
    form.dark_background_color,
    form.dark_surface_color,
    form.font_family,
    form.border_radius,
    form.app_name,
    form.display_density,
  ],
  () => {
    settingsStore.settings.theme = form.theme;
    settingsStore.settings.primary_color = form.primary_color;
    settingsStore.settings.secondary_color = form.secondary_color;
    settingsStore.settings.light_background_color = form.light_background_color;
    settingsStore.settings.light_surface_color = form.light_surface_color;
    settingsStore.settings.dark_background_color = form.dark_background_color;
    settingsStore.settings.dark_surface_color = form.dark_surface_color;
    settingsStore.settings.font_family = form.font_family;
    settingsStore.settings.border_radius = form.border_radius;
    settingsStore.settings.app_name = form.app_name;
    settingsStore.settings.display_density = form.display_density;
    settingsStore.applyTheme();
  },
);

onMounted(async () => {
  try {
    const data = await settingsService.getAll();
    Object.keys(form).forEach((key) => {
      if (data[key] !== undefined && data[key] !== null) {
        form[key] = data[key];
      }
    });
  } catch (err) {
  } finally {
    loading.value = false;
  }
});

const saveSettings = async () => {
  saving.value = true;
  try {
    const data = await settingsService.update(form);
    Object.keys(form).forEach((key) => {
      if (data[key] !== undefined && data[key] !== null) {
        form[key] = data[key];
      }
    });
    await settingsStore.fetchSettings();
  } catch {
    // error notification shown automatically by axios interceptor
  } finally {
    saving.value = false;
  }
};

const testSmtpConnection = async () => {
  await saveSettings();
  testingSmtp.value = true;
  try {
    await settingsService.testSmtp();
  } catch {
    // error notification shown automatically by axios interceptor
  } finally {
    testingSmtp.value = false;
  }
};

const resetDefaults = () => {
  Object.assign(form, defaults);
  settingsStore.settings.theme = defaults.theme;
  settingsStore.settings.primary_color = defaults.primary_color;
  settingsStore.settings.secondary_color = defaults.secondary_color;
  settingsStore.settings.light_background_color = defaults.light_background_color;
  settingsStore.settings.light_surface_color = defaults.light_surface_color;
  settingsStore.settings.dark_background_color = defaults.dark_background_color;
  settingsStore.settings.dark_surface_color = defaults.dark_surface_color;
  settingsStore.settings.font_family = defaults.font_family;
  settingsStore.settings.border_radius = defaults.border_radius;
  settingsStore.settings.display_density = defaults.display_density;
  settingsStore.applyTheme();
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
      <v-form @submit.prevent="saveSettings">
        <v-card variant="flat" class="border">
          <v-row no-gutters>
            <v-col cols="auto" class="settings-sidebar">
              <v-tabs
                v-model="activeTab"
                direction="vertical"
                color="primary"
                class="settings-tabs"
              >
                <v-tab value="general" prepend-icon="mdi-cog-outline">
                  General
                </v-tab>
                <v-tab value="notifications" prepend-icon="mdi-bell-outline">
                  Notifications
                </v-tab>
                <v-tab value="smtp" prepend-icon="mdi-email-fast-outline">
                  SMTP / Email
                </v-tab>
                <v-tab value="dashboard" prepend-icon="mdi-monitor-dashboard">
                  Dashboard
                </v-tab>
                <v-tab value="appearance" prepend-icon="mdi-palette-outline">
                  Appearance
                </v-tab>
              </v-tabs>
            </v-col>

            <v-divider vertical />

            <v-col class="settings-content">
              <v-tabs-window v-model="activeTab">
                <!-- ── General Monitoring ── -->
                <v-tabs-window-item value="general">
                  <v-card-text class="pa-6">
                    <div class="text-h6 mb-1">General Monitoring</div>
                    <div class="text-body-2 text-medium-emphasis mb-5">
                      Core polling and data retention settings
                    </div>

                    <v-row>
                      <v-col cols="12" md="6">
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
                          prepend-inner-icon="mdi-timer-outline"
                        />
                      </v-col>

                      <v-col cols="12" md="6">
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
                      </v-col>

                      <v-col cols="12" md="6">
                        <v-text-field
                          v-model.number="form.ai_train_interval"
                          label="AI Training Interval"
                          type="number"
                          suffix="hours"
                          min="0.25"
                          max="168"
                          step="0.1"
                          hint="How often AI models are retrained (in hours)"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-brain"
                        />
                      </v-col>
                    </v-row>
                  </v-card-text>
                </v-tabs-window-item>

                <!-- ── Notifications ── -->
                <v-tabs-window-item value="notifications">
                  <v-card-text class="pa-6">
                    <div class="text-h6 mb-1">Notifications</div>
                    <div class="text-body-2 text-medium-emphasis mb-5">
                      Email and sound alert preferences
                    </div>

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
                </v-tabs-window-item>

                <!-- ── SMTP / Email ── -->
                <v-tabs-window-item value="smtp">
                  <v-card-text class="pa-6">
                    <div class="text-h6 mb-1">SMTP Configuration</div>
                    <div class="text-body-2 text-medium-emphasis mb-5">
                      Configure the outgoing mail server used for alert
                      notifications
                    </div>

                    <v-row>
                      <v-col cols="12" md="8">
                        <v-text-field
                          v-model="form.smtp_host"
                          label="SMTP Host"
                          placeholder="smtp.example.com"
                          hint="Hostname or IP of your mail server"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-server-outline"
                        />
                      </v-col>

                      <v-col cols="12" md="4">
                        <v-text-field
                          v-model.number="form.smtp_port"
                          label="Port"
                          type="number"
                          min="1"
                          max="65535"
                          hint="Common ports: 25, 465 (SSL), 587 (TLS)"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-ethernet"
                        />
                      </v-col>

                      <v-col cols="12" md="6">
                        <v-text-field
                          v-model="form.smtp_username"
                          label="Username"
                          hint="Leave blank if no authentication required"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-account-outline"
                          autocomplete="off"
                        />
                      </v-col>

                      <v-col cols="12" md="6">
                        <v-text-field
                          v-model="form.smtp_password"
                          label="Password"
                          :type="showSmtpPassword ? 'text' : 'password'"
                          :append-inner-icon="
                            showSmtpPassword ? 'mdi-eye-off' : 'mdi-eye'
                          "
                          @click:append-inner="
                            showSmtpPassword = !showSmtpPassword
                          "
                          hint="Leave blank if no authentication required"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-lock-outline"
                          autocomplete="new-password"
                        />
                      </v-col>

                      <v-col cols="12" md="6">
                        <v-text-field
                          v-model="form.smtp_from_address"
                          label="From Address"
                          type="email"
                          placeholder="monitoring@example.com"
                          hint="Sender address for outgoing emails"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-email-edit-outline"
                        />
                      </v-col>

                      <v-col cols="12" md="6" class="d-flex align-center">
                        <div>
                          <div class="text-body-1 font-weight-medium">
                            Use TLS / SSL
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            Enable for port 465 (SSL) or STARTTLS on port 587
                          </div>
                        </div>
                        <v-spacer />
                        <v-switch
                          v-model="form.smtp_secure"
                          color="primary"
                          hide-details
                          inset
                        />
                      </v-col>
                    </v-row>

                    <v-divider class="my-5" />

                    <v-btn
                      variant="outlined"
                      color="primary"
                      :loading="testingSmtp"
                      :disabled="!form.smtp_host"
                      prepend-icon="mdi-email-check-outline"
                      @click="testSmtpConnection"
                    >
                      Send Test Email
                    </v-btn>
                    <div class="text-caption text-medium-emphasis mt-2">
                      Sends a test email to the notification address configured
                      in the Notifications tab. Settings are saved automatically
                      before sending.
                    </div>
                  </v-card-text>
                </v-tabs-window-item>

                <!-- ── Dashboard Display ── -->
                <v-tabs-window-item value="dashboard">
                  <v-card-text class="pa-6">
                    <div class="text-h6 mb-1">Dashboard Display</div>
                    <div class="text-body-2 text-medium-emphasis mb-5">
                      Control real-time chart behavior
                    </div>

                    <v-row>
                      <v-col cols="12" md="6">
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
                          prepend-inner-icon="mdi-refresh"
                        />
                      </v-col>

                      <v-col cols="12" md="6">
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
                      </v-col>

                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Layout Density
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Adjust how much information is displayed on the
                          dashboard
                        </div>
                        <v-btn-toggle
                          v-model="form.display_density"
                          mandatory
                          color="primary"
                          variant="outlined"
                          density="comfortable"
                          rounded="lg"
                        >
                          <v-btn
                            value="comfortable"
                            prepend-icon="mdi-view-headline"
                          >
                            Comfortable
                          </v-btn>
                          <v-btn
                            value="standard"
                            prepend-icon="mdi-view-sequential"
                          >
                            Standard
                          </v-btn>
                          <v-btn
                            value="compact"
                            prepend-icon="mdi-view-grid-outline"
                          >
                            Compact
                          </v-btn>
                        </v-btn-toggle>
                      </v-col>
                    </v-row>
                  </v-card-text>
                </v-tabs-window-item>

                <!-- ── Appearance & Branding ── -->
                <v-tabs-window-item value="appearance">
                  <v-card-text class="pa-6">
                    <div class="text-h6 mb-1">Appearance & Branding</div>
                    <div class="text-body-2 text-medium-emphasis mb-5">
                      Customize theme, colors, typography, and card borders
                    </div>

                    <v-row>
                      <!-- App Name -->
                      <v-col cols="12" md="6">
                        <v-text-field
                          v-model="form.app_name"
                          label="Application Name"
                          hint="Displayed in the sidebar and app bar"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-rename-outline"
                          maxlength="40"
                          counter
                        />
                      </v-col>

                      <!-- Active Theme -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Default Theme
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Default dark or light mode preference
                        </div>
                        <v-btn-toggle
                          v-model="form.theme"
                          mandatory
                          color="primary"
                          variant="outlined"
                          density="comfortable"
                          rounded="lg"
                        >
                          <v-btn value="dark" prepend-icon="mdi-weather-night">
                            Dark Mode
                          </v-btn>
                          <v-btn value="light" prepend-icon="mdi-weather-sunny">
                            Light Mode
                          </v-btn>
                        </v-btn-toggle>
                      </v-col>

                      <!-- Font Family -->
                      <v-col cols="12" md="6">
                        <v-select
                          v-model="form.font_family"
                          :items="['Inter', 'Outfit', 'Roboto', 'JetBrains Mono']"
                          label="Font Family"
                          hint="Dashboard typography styling"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-format-font"
                        />
                      </v-col>

                      <!-- Border Radius -->
                      <v-col cols="12" md="6">
                        <v-select
                          v-model="form.border_radius"
                          :items="[
                            { title: 'Sharp (0px)', value: '0px' },
                            { title: 'Compact (4px)', value: '4px' },
                            { title: 'Standard (8px)', value: '8px' },
                            { title: 'Rounded (12px)', value: '12px' },
                            { title: 'Extra Rounded (16px)', value: '16px' }
                          ]"
                          label="Card & Button Rounding"
                          hint="Controls visual softness of UI panels"
                          persistent-hint
                          variant="outlined"
                          density="comfortable"
                          prepend-inner-icon="mdi-rounded-corner"
                        />
                      </v-col>

                      <!-- Primary Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Primary Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Used for buttons, active items, and accents
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="primaryMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.primary_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.primary_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.primary_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>

                      <!-- Secondary Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Secondary Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Used for secondary buttons and UI elements
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="secondaryMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.secondary_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.secondary_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.secondary_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>

                      <v-col cols="12"><v-divider /></v-col>

                      <!-- Light Background Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Light Background Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Main background in Light Mode
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="lightBgMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.light_background_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.light_background_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.light_background_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>

                      <!-- Light Surface Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Light Surface Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Card and panel surface in Light Mode
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="lightSurfMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.light_surface_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.light_surface_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.light_surface_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>

                      <!-- Dark Background Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Dark Background Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Main background in Dark Mode
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="darkBgMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.dark_background_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.dark_background_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.dark_background_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>

                      <!-- Dark Surface Color -->
                      <v-col cols="12" md="6">
                        <div class="text-body-1 font-weight-medium mb-1">
                          Dark Surface Color
                        </div>
                        <div class="text-caption text-medium-emphasis mb-3">
                          Card and panel surface in Dark Mode
                        </div>
                        <div class="d-flex align-center ga-3">
                          <v-menu
                            v-model="darkSurfMenu"
                            :close-on-content-click="false"
                            location="bottom start"
                          >
                            <template v-slot:activator="{ props }">
                              <v-btn
                                v-bind="props"
                                :color="form.dark_surface_color"
                                variant="flat"
                                size="40"
                                rounded="lg"
                                class="color-swatch elevation-2"
                              >
                                <v-icon color="white" size="20"
                                  >mdi-eyedropper</v-icon
                                >
                              </v-btn>
                            </template>
                            <v-color-picker
                              v-model="form.dark_surface_color"
                              mode="hexa"
                              show-swatches
                              elevation="4"
                            />
                          </v-menu>
                          <v-text-field
                            v-model="form.dark_surface_color"
                            variant="outlined"
                            density="compact"
                            hide-details
                            style="max-width: 140px"
                            prepend-inner-icon="mdi-pound"
                          />
                        </div>
                      </v-col>
                    </v-row>
                  </v-card-text>
                </v-tabs-window-item>
              </v-tabs-window>
            </v-col>
          </v-row>
        </v-card>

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
.color-swatch {
  min-width: 40px !important;
  width: 40px !important;
  height: 40px !important;
}

.settings-sidebar {
  min-width: 200px;
}

.settings-sidebar .v-tabs {
  height: 100%;
}

.settings-content {
  min-height: 400px;
}
</style>

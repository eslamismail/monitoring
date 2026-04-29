import { defineStore } from "pinia";
import { authService, settingsService } from "@api";
import { vuetify } from "@plugins/vuetify";
import { useAuthStore } from "./auth";

export const useSettingsStore = defineStore("settings", {
  state: () => ({
    settings: {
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
      display_density: "comfortable",
    } as Record<string, any>,
    loaded: false,
  }),
  getters: {
    chartTimeWindow: (state): number => state.settings.chart_time_window ?? 60,
    soundEnabled: (state): boolean =>
      state.settings.sound_notifications ?? true,
    dashboardRefreshRate: (state): number =>
      state.settings.dashboard_refresh_rate ?? 5,
    appTheme: (state): string => state.settings.theme ?? "dark",
    primaryColor: (state): string => state.settings.primary_color ?? "#2196F3",
    secondaryColor: (state): string =>
      state.settings.secondary_color ?? "#424242",
    appName: (state): string => state.settings.app_name ?? "MonitorApp",
    displayDensity: (state): string =>
      state.settings.display_density ?? "comfortable",
  },
  actions: {
    async fetchSettings(userSettings?: Record<string, any>) {
      try {
        const res = await settingsService.getAll();
        const data = (res as any)?.data ?? res;

        // Merge fetched system settings over defaults
        Object.keys(data).forEach((key) => {
          if (data[key] !== undefined && data[key] !== null) {
            this.settings[key] = data[key];
          }
        });

        // Merge user-specific settings if provided or from authStore (takes precedence)
        let uiSettings = userSettings;
        if (!uiSettings) {
          const authStore = useAuthStore();
          uiSettings = authStore.user?.ui_settings;
        }

        if (uiSettings) {
          Object.keys(uiSettings).forEach((key) => {
            if (uiSettings[key] !== undefined && uiSettings[key] !== null) {
              this.settings[key] = uiSettings[key];
            }
          });
        }

        this.loaded = true;
        this.applyTheme();
      } catch {
        // silently ignore — defaults remain active
      }
    },

    async fetchPublicSettings() {
      try {
        const res = await settingsService.getPublic();
        const data = (res as any)?.data ?? res;

        // Merge fetched public settings over defaults
        Object.keys(data).forEach((key) => {
          if (data[key] !== undefined && data[key] !== null) {
            this.settings[key] = data[key];
          }
        });

        // Don't mark as loaded since full settings aren't fetched
        this.applyTheme();
      } catch {
        // silently ignore — defaults remain active
      }
    },

    async updateUserSetting(key: string, value: any) {
      // Optimistically update local state
      this.settings[key] = value;
      if (key === "theme") this.applyTheme();

      try {
        await authService.updateProfile({
          ui_settings: { [key]: value },
        });
      } catch (err) {
        console.error("Failed to persist user setting:", err);
      }
    },

    applyTheme() {
      const theme = this.settings.theme || "light";
      // Set active theme name (using non-deprecated API)
      const themeName = theme === "light" ? "light" : "dark";
      if (vuetify.theme.change) {
        vuetify.theme.change(themeName);
      } else {
        vuetify.theme.global.name.value = themeName;
      }

      // Apply custom primary/secondary colors to both themes
      const primary = this.settings.primary_color || "#2196F3";
      const secondary = this.settings.secondary_color || "#424242";

      vuetify.theme.themes.value.light.colors.primary = primary;
      vuetify.theme.themes.value.light.colors.secondary = secondary;
      vuetify.theme.themes.value.dark.colors.primary = primary;
      vuetify.theme.themes.value.dark.colors.secondary = secondary;
    },
  },
});

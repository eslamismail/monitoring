import { defineStore } from "pinia";
import { settingsService } from "@api";
import { vuetify } from "@plugins/vuetify";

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
      light_background_color: "#f8fafc",
      light_surface_color: "#ffffff",
      dark_background_color: "#0f172a",
      dark_surface_color: "#1e293b",
      font_family: "Inter",
      border_radius: "8px",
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
    async fetchSettings(_userSettings?: Record<string, any>) {
      try {
        const res = await settingsService.getAll();
        const data = (res as any)?.data ?? res;

        // Merge fetched system settings over defaults
        Object.keys(data).forEach((key) => {
          if (data[key] !== undefined && data[key] !== null) {
            this.settings[key] = data[key];
          }
        });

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
        await settingsService.update({ [key]: value });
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

      // 1. Apply primary/secondary colors
      const primary = this.settings.primary_color || (themeName === "light" ? "#4f46e5" : "#6366f1");
      const secondary = this.settings.secondary_color || (themeName === "light" ? "#6366f1" : "#818cf8");

      vuetify.theme.themes.value.light.colors.primary = primary;
      vuetify.theme.themes.value.light.colors.secondary = secondary;
      vuetify.theme.themes.value.dark.colors.primary = primary;
      vuetify.theme.themes.value.dark.colors.secondary = secondary;

      // 2. Apply background/surface colors
      const lightBg = this.settings.light_background_color || "#f8fafc";
      const lightSurf = this.settings.light_surface_color || "#ffffff";
      const darkBg = this.settings.dark_background_color || "#0f172a";
      const darkSurf = this.settings.dark_surface_color || "#1e293b";

      vuetify.theme.themes.value.light.colors.background = lightBg;
      vuetify.theme.themes.value.light.colors.surface = lightSurf;
      vuetify.theme.themes.value.dark.colors.background = darkBg;
      vuetify.theme.themes.value.dark.colors.surface = darkSurf;

      // 3. Apply font family (set css variable on :root)
      const fontFamily = this.settings.font_family || "Inter";
      document.documentElement.style.setProperty("--app-font-family", `"${fontFamily}", system-ui, sans-serif`);

      // 4. Apply border radius (set css variable on :root)
      const borderRadius = this.settings.border_radius || "8px";
      document.documentElement.style.setProperty("--app-card-border-radius", borderRadius);
      document.documentElement.style.setProperty("--app-btn-border-radius", borderRadius);
      document.documentElement.style.setProperty("--app-input-border-radius", borderRadius);
    },
  },
});

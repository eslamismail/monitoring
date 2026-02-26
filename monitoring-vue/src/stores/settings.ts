import { defineStore } from "pinia";
import axios from "../utils/axios";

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
    } as Record<string, any>,
    loaded: false,
  }),
  getters: {
    chartTimeWindow: (state): number => state.settings.chart_time_window ?? 60,
    soundEnabled: (state): boolean =>
      state.settings.sound_notifications ?? true,
    dashboardRefreshRate: (state): number =>
      state.settings.dashboard_refresh_rate ?? 5,
  },
  actions: {
    async fetchSettings() {
      try {
        const { data } = await axios.get("/settings");
        // Merge fetched settings over defaults
        Object.keys(data).forEach((key) => {
          if (data[key] !== undefined && data[key] !== null) {
            this.settings[key] = data[key];
          }
        });
        this.loaded = true;
      } catch (err) {
        console.error("Failed to fetch settings:", err);
      }
    },
  },
});

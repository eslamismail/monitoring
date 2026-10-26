import { defineStore } from "pinia";
import { useNotificationStore, type NotificationType } from "./notification";
import type { Device, DashboardStats, Incident } from "@types";
import axios from "@utils/axios";

export const useMonitoringStore = defineStore("monitoring", {
  state: () => ({
    devices: [] as Device[],
    incidents: [] as Incident[],
    globalStats: {
      total: 0,
      online: 0,
      offline: 0,
      warning: 0,
      critical: 0,
    } as DashboardStats,
    avgMetrics: {
      cpu: 0,
      memory: 0,
      disk: 0,
    } as Record<string, number>,
    isConnected: false,
    openIncidentsCount: 0,
  }),
  actions: {
    /**
     * Update store from a `dashboard.updated` WebSocket event.
     * Called from any component that listens for dashboard updates —
     * keeps all components in sync via reactive store.
     */
    updateFromDashboard(event: any) {
      if (event.global_stats) {
        this.globalStats = event.global_stats;
      }
      if (event.devices) {
        this.devices = event.devices;
      }
      if (event.incidents) {
        this.incidents = event.incidents;
      }
    },

    /**
     * Update the status/metrics of a single device in the list.
     */
    updateDeviceStatus(
      deviceId: number,
      status: string,
      metrics?: Record<string, any>,
    ) {
      const device = this.devices.find((d) => d.id === deviceId);
      if (device) {
        device.status = status as Device["status"];
        if (metrics) {
          device.latestMetrics = metrics;
        }
      }
    },

    setConnected(val: boolean) {
      this.isConnected = val;
    },
    setOpenIncidentsCount(n: number) {
      this.openIncidentsCount = Math.max(0, n);
    },
    incrementOpenIncidents() {
      this.openIncidentsCount += 1;
    },
    decrementOpenIncidents(n = 1) {
      this.openIncidentsCount = Math.max(0, this.openIncidentsCount - n);
    },
    clearOpenIncidentsCount() {
      this.openIncidentsCount = 0;
    },
    async fetchOpenIncidentsCount() {
      try {
        const res = await axios.get("/incidents/stats");
        const stats = res?.data ?? res;
        this.setOpenIncidentsCount(Number(stats?.open ?? 0));
        return stats;
      } catch {
        // silently ignore — stale count is acceptable
      }
    },
    showSnackbar(
      message: string,
      color: string = "success",
      timeout: number = 5000,
      severity: string = "info",
      device: string = "",
      action?: { label: string; onClick: () => void },
    ) {
      // Map Vuetify colors/severity to our notification types
      const typeMap: Record<string, NotificationType> = {
        success: "success",
        error: "error",
        warning: "warning",
        critical: "error",
        info: "info",
        grey: "info",
      };

      const type = typeMap[severity] || typeMap[color] || "info";

      const notificationStore = useNotificationStore();
      notificationStore.show(message, type, timeout, device, action);
    },
  },
});

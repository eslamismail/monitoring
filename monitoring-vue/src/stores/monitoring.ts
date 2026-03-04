import { defineStore } from "pinia";
import type { Device, DashboardStats, Incident } from "@types";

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
  },
});

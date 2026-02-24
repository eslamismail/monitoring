import { defineStore } from "pinia";
import socket from "../utils/socket";

export interface DeviceState {
  id: number;
  status: string;
  [key: string]: any;
}

export interface IncidentState {
  [key: string]: any;
}

export const useMonitoringStore = defineStore("monitoring", {
  state: () => ({
    devices: [] as DeviceState[],
    incidents: [] as IncidentState[],
    globalStats: {
      total: 0,
      online: 0,
      offline: 0,
      warning: 0,
      critical: 0,
    } as any,
    avgMetrics: {
      cpu: 0,
      memory: 0,
      disk: 0,
    } as any,
    isConnected: false,
  }),
  actions: {
    initWebSockets() {
      socket.on("connect", () => {
        this.isConnected = true;
        socket.emit("join", "dashboard");
        socket.emit("join", "alerts");
      });

      socket.on("disconnect", () => {
        this.isConnected = false;
      });

      socket.on("dashboard.updated", (event) => {
        if (event.device_id && event.status) {
          const idx = this.devices.findIndex((d) => d.id === event.device_id);
          if (idx !== -1) {
            this.devices[idx].status = event.status;
          }
        }
        if (event.global_stats) {
          if (event.global_stats.devices) {
            this.globalStats = event.global_stats.devices;
          }
          if (event.global_stats.cpu !== undefined)
            this.avgMetrics.cpu = event.global_stats.cpu;
          if (event.global_stats.memory !== undefined)
            this.avgMetrics.memory = event.global_stats.memory;
          if (event.global_stats.disk !== undefined)
            this.avgMetrics.disk = event.global_stats.disk;
        }
      });

      socket.on("alert.triggered", (event) => {
        this.incidents.unshift(event);
        if (this.incidents.length > 50) this.incidents.pop();
      });
    },
    closeWebSockets() {
      socket.off("dashboard.updated");
      socket.off("alert.triggered");
      socket.emit("leave", "dashboard");
      socket.emit("leave", "alerts");
    },
  },
});

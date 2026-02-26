import { defineStore } from "pinia";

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
  actions: {},
});

import axios from "@utils/axios";

export const dashboardService = {
  async getStats(): Promise<any> {
    const { data } = await axios.get("/dashboard/stats");
    return data;
  },

  async getDevices(): Promise<any> {
    const { data } = await axios.get("/dashboard/devices");
    return data;
  },

  async getChartData(): Promise<any> {
    const { data } = await axios.get("/dashboard/chart");
    return data;
  },

  async getActiveIncidents(): Promise<any> {
    const { data } = await axios.get("/incidents?status=open");
    return data;
  },
};

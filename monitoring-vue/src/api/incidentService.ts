import axios from "@utils/axios";
import type { Incident, UnifiedResponse } from "@types";

export const incidentService = {
  async getAll(params?: any): Promise<any> {
    return axios.get("/incidents", { params });
  },

  async getStats(): Promise<any> {
    const { data } = await axios.get("/incidents/stats");
    return data;
  },

  async getById(id: string | number): Promise<Incident> {
    const { data } = await axios.get(`/incidents/${id}`);
    return data;
  },

  async getHistory(id: string | number): Promise<UnifiedResponse<any[]>> {
    return axios.get(`/incidents/${id}/history`);
  },

  async acknowledge(id: string | number): Promise<any> {
    const { data } = await axios.post(`/incidents/${id}/acknowledge`);
    return data;
  },

  async resolve(id: string | number, notes?: string): Promise<any> {
    const { data } = await axios.post(`/incidents/${id}/resolve`, {
      notes,
    });
    return data;
  },
  async getForensic(id: string | number): Promise<any> {
    const { data } = await axios.get(`/incidents/${id}/forensic`);
    return data;
  },
};

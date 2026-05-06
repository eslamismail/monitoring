import axios from "@utils/axios";
import type { Device, DeviceGroup, UnifiedResponse } from "@types";

export interface DeviceQueryParams {
  page?: number;
  search?: string;
  status?: string;
  group?: number | null;
}

export const deviceService = {
  async getAll(
    params: DeviceQueryParams = {},
  ): Promise<UnifiedResponse<Device[]>> {
    return axios.get("/devices", { params });
  },

  async getGroups(): Promise<DeviceGroup[]> {
    const { data } = await axios.get("/device-groups");
    return data;
  },

  async getById(id: string | number): Promise<Device> {
    const { data } = await axios.get(`/devices/${id}`);
    return data;
  },

  async create(device: Partial<Device>): Promise<Device> {
    const { data } = await axios.post("/devices", device);
    return data;
  },

  async update(id: string | number, device: Partial<Device>): Promise<Device> {
    const { data } = await axios.put(`/devices/${id}`, device);
    return data;
  },

  async delete(id: string | number): Promise<void> {
    await axios.delete(`/devices/${id}`);
  },

  async getMetricsHistory(
    id: string | number,
    params?: any,
  ): Promise<UnifiedResponse<any[]>> {
    return axios.get(`/devices/${id}/metrics-history`, {
      params,
    });
  },

  async getMetrics(id: string | number, params?: any): Promise<any> {
    const { data } = await axios.get(`/devices/${id}/metrics`, { params });
    return data;
  },
  async getPredictionHistory(
    id: string | number,
    params?: any,
  ): Promise<any[]> {
    const { data } = await axios.get(`/devices/${id}/prediction-history`, {
      params,
    });
    return data;
  },
  async toggleStatus(id: string | number): Promise<Device> {
    const { data } = await axios.post(`/devices/${id}/toggle-status`);
    return data;
  },
};

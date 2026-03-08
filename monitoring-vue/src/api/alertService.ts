import axios from "@utils/axios";
import type { Alert, UnifiedResponse } from "@types";

export const alertService = {
  async getAll(params?: any): Promise<UnifiedResponse<Alert[]>> {
    return axios.get("/alerts", { params });
  },

  async getById(id: string | number): Promise<Alert> {
    const { data } = await axios.get(`/alerts/${id}`);
    return data;
  },

  async create(alert: any): Promise<Alert> {
    const { data } = await axios.post("/alerts", alert);
    return data;
  },

  async update(id: string | number, alert: any): Promise<Alert> {
    const { data } = await axios.put(`/alerts/${id}`, alert);
    return data;
  },

  async delete(id: string | number): Promise<void> {
    await axios.delete(`/alerts/${id}`);
  },

  async toggle(id: string | number, isActive: boolean): Promise<Alert> {
    const { data } = await axios.put(`/alerts/${id}/toggle`, {
      is_active: isActive,
    });
    return data;
  },
};

import axios from "@utils/axios";

export const alertService = {
  async getAll(params?: any): Promise<any> {
    const { data } = await axios.get("/alerts", { params });
    return data;
  },

  async getById(id: string | number): Promise<any> {
    const { data } = await axios.get(`/alerts/${id}`);
    return data;
  },

  async create(alert: any): Promise<any> {
    const { data } = await axios.post("/alerts", alert);
    return data;
  },

  async update(id: string | number, alert: any): Promise<any> {
    const { data } = await axios.put(`/alerts/${id}`, alert);
    return data;
  },

  async delete(id: string | number): Promise<void> {
    await axios.delete(`/alerts/${id}`);
  },

  async toggle(id: string | number, isActive: boolean): Promise<any> {
    const { data } = await axios.put(`/alerts/${id}/toggle`, {
      is_active: isActive,
    });
    return data;
  },
};

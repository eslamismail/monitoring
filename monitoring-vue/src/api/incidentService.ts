import axios from "@utils/axios";

export const incidentService = {
  async getAll(params?: any): Promise<any> {
    const { data } = await axios.get("/incidents", { params });
    return data;
  },

  async getStats(): Promise<any> {
    const { data } = await axios.get("/incidents/stats");
    return data;
  },

  async getById(id: string | number): Promise<any> {
    const { data } = await axios.get(`/incidents/${id}`);
    return data;
  },

  async getHistory(id: string | number): Promise<any> {
    const { data } = await axios.get(`/incidents/${id}/history`);
    return data;
  },

  async acknowledge(id: string | number): Promise<any> {
    const { data } = await axios.post(`/incidents/${id}/acknowledge`);
    return data;
  },

  async resolve(id: string | number, resolution?: string): Promise<any> {
    const { data } = await axios.post(`/incidents/${id}/resolve`, {
      resolution,
    });
    return data;
  },
};

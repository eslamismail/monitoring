import axios from "@utils/axios";

export const settingsService = {
  async getAll(): Promise<any> {
    const { data } = await axios.get("/settings");
    return data;
  },

  async getPublic(): Promise<any> {
    const { data } = await axios.get("/settings/public");
    return data;
  },

  async update(settings: any): Promise<any> {
    const { data } = await axios.put("/settings", { settings });
    return data;
  },

  async testSmtp(): Promise<any> {
    const { data } = await axios.post("/settings/test-smtp");
    return data;
  },
};

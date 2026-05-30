import axios from "@utils/axios";

export const userService = {
  async getAll() {
    const res = await axios.get("/users");
    return res.data;
  },
  async getOne(id: number) {
    const res = await axios.get(`/users/${id}`);
    return res.data;
  },
  async create(data: {
    name: string;
    email: string;
    password: string;
    role?: string;
  }) {
    const res = await axios.post("/users", data);
    return res.data;
  },
  async update(
    id: number,
    data: { name?: string; email?: string; password?: string; role?: string },
  ) {
    const res = await axios.put(`/users/${id}`, data);
    return res.data;
  },
  async delete(id: number) {
    const res = await axios.delete(`/users/${id}`);
    return res.data;
  },
  async updateSubscription(
    id: number,
    data: { plan_id: number; duration: "monthly" | "yearly" },
  ) {
    const res = await axios.put(`/users/${id}/subscription`, data);
    return res.data;
  },
  async cancelSubscription(id: number) {
    const res = await axios.delete(`/users/${id}/subscription`);
    return res.data;
  },
};

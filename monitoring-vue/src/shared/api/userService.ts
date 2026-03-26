import axios from "@utils/axios";

export const userService = {
  getAll() {
    return axios.get("/users").then((res) => res.data);
  },
  getOne(id: number) {
    return axios.get(`/users/${id}`).then((res) => res.data);
  },
  create(data: {
    name: string;
    email: string;
    password: string;
    role?: string;
  }) {
    return axios.post("/users", data).then((res) => res.data);
  },
  update(
    id: number,
    data: { name?: string; email?: string; password?: string; role?: string },
  ) {
    return axios.put(`/users/${id}`, data).then((res) => res.data);
  },
  delete(id: number) {
    return axios.delete(`/users/${id}`).then((res) => res.data);
  },
};

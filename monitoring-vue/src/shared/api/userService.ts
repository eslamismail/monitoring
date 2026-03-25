import axios from "@utils/axios";

export const userService = {
  getAll() {
    return axios.get("/users").then((res) => res.data);
  },
  delete(id: number) {
    return axios.delete(`/users/${id}`).then((res) => res.data);
  },
};

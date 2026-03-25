import { defineStore } from "pinia";
import { authService } from "@api";
import socket from "@utils/socket";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    user: null as any,
    token: localStorage.getItem("token") || null,
    loading: false,
  }),
  getters: {
    isAuthenticated: (state) => !!state.token,
    isAdmin: (state) =>
      state.user?.roles?.includes("admin") || state.user?.role === "admin",
  },
  actions: {
    async login(credentials: any) {
      this.loading = true;
      try {
        const data = await authService.login(credentials);
        if (data.token) {
          this.token = data.token;
          localStorage.setItem("token", this.token!);
          socket.auth = { token: this.token };
          if (!socket.connected) {
            socket.connect();
          }
          await this.fetchUser();
        } else {
          throw new Error("Login failed: No token received");
        }
      } finally {
        this.loading = false;
      }
    },
    async fetchUser() {
      if (!this.token) return;
      try {
        this.user = await authService.getCurrentUser();
      } catch (err) {
        this.logout();
      }
    },
    logout() {
      this.user = null;
      this.token = null;
      authService.logout();
      socket.disconnect();
    },
  },
});

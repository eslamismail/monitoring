import { defineStore } from "pinia";
import { authService } from "@api";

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
        this.token = data.token; // My service uses 'token' instead of 'access_token' to be generic
        localStorage.setItem("token", this.token!);
        await this.fetchUser();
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
    },
  },
});

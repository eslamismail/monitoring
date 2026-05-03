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
    isAdmin: (state) => {
      if (!state.user) return false;
      return Array.isArray(state.user.roles)
        ? state.user.roles.some((r: any) =>
            ["admin", "super_admin", "superadmin"].includes(r.slug),
          )
        : false;
    },
    isSuperAdmin: (state) => {
      if (!state.user) return false;
      return Array.isArray(state.user.roles)
        ? state.user.roles.some((r: any) =>
            ["super_admin", "superadmin"].includes(r.slug),
          )
        : false;
    },
  },
  actions: {
    async login(credentials: any) {
      this.loading = true;
      try {
        const res = await authService.login(credentials);
        const data = (res as any)?.data ?? res;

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
    async socialLogin(token: string) {
      this.loading = true;
      try {
        this.token = token;
        localStorage.setItem("token", this.token);
        socket.auth = { token: this.token };
        if (!socket.connected) {
          socket.connect();
        }
        await this.fetchUser();
      } finally {
        this.loading = false;
      }
    },
    async fetchUser() {
      if (!this.token) return;
      try {
        const res = await authService.getCurrentUser();
        this.user = res?.data ?? res;
      } catch {
        this.logout();
      }
    },
    async logout() {
      this.user = null;
      this.token = null;
      await authService.logout();
      await socket.disconnect();
    },
  },
});

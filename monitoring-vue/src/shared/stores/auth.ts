import { defineStore } from "pinia";
import { authService } from "@api";
import socket from "@utils/socket";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    user: null as any,
    subscription: null as any,
    token: localStorage.getItem("token") || null,
    loading: false,
  }),
  getters: {
    isAuthenticated: (state) => !!state.token,
    isAdmin: (state) => {
      if (!state.user) return false;
      const roles = state.user.roles || state.user.userRoles;
      return Array.isArray(roles)
        ? roles.some((r: any) =>
            ["admin", "super_admin", "superadmin"].includes(r.slug),
          )
        : false;
    },
    hasActiveSubscription: (state): boolean => {
      if (!state.user) return false;

      // Use the isAdmin getter logic
      const roles = state.user.roles || state.user.userRoles;
      const isAdmin =
        Array.isArray(roles) &&
        roles.some((r: any) =>
          ["admin", "super_admin", "superadmin"].includes(r.slug),
        );

      if (isAdmin) return true;

      // Check if there is an active plan in the subscription object
      return !!state.subscription;
    },
    isSuperAdmin: (state) => {
      if (!state.user) return false;
      const roles = state.user.roles || state.user.userRoles;
      return Array.isArray(roles)
        ? roles.some((r: any) => ["super_admin", "superadmin"].includes(r.slug))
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
        // Backend returns { status, data: user, ... }
        const userData = res?.data || res;
        this.user = userData;

        // Extract plan from nested subscription if it exists and is active
        if (
          userData.subscription &&
          userData.subscription.status === "active" &&
          userData.subscription.plan
        ) {
          this.subscription = userData.subscription.plan;
        } else {
          this.subscription = null;
        }
      } catch (error) {
        console.error("Fetch user failed:", error);
        this.logout();
      }
    },
    async logout() {
      this.user = null;
      this.subscription = null;
      this.token = null;
      await authService.logout();
      await socket.disconnect();
    },
  },
});

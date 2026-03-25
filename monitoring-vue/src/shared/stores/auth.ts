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
      // Handle direct role property or roles array
      const userRole = state.user.role;
      if (userRole === "admin") return true;
      
      if (Array.isArray(state.user.roles)) {
        return state.user.roles.some((r: any) =>
          typeof r === "string" ? r === "admin" : r.slug === "admin"
        );
      }
      return false;
    },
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
          
          // Apply roles to vue-gates
          import('vue').then(() => {
            // Vue 3 global properties hack / standard interface for vue-gates might vary.
            // Often accessible via $gates if injected.
          });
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
        // Set roles in vue-gates
        const roles = this.user?.roles?.map((r: any) => typeof r === 'string' ? r : r.slug) || [];
        if (this.user?.role === 'admin' && !roles.includes('admin')) roles.push('admin'); // Fallback
        
        // vue-gates sets roles on the global instance
        // In Vue 3, vue-gates attaches $gates to globalProperties.
        // We'll dispatch a custom event or let components access $gates.
        // As a workaround if $gates is not directly available here:
        window.localStorage.setItem('vue-gates-roles', JSON.stringify(roles));
        if ((window as any).$gates) {
          (window as any).$gates.setRoles(roles);
        }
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

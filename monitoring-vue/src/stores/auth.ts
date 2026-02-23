import { defineStore } from "pinia";
import axios from "../utils/axios";

export const useAuthStore = defineStore("auth", {
    state: () => ({
        user: null as any,
        token: localStorage.getItem("token") || null,
        loading: false,
    }),
    getters: {
        isAuthenticated: (state) => !!state.token,
        isAdmin: (state) =>
            state.user?.roles?.includes("admin") ||
            state.user?.role === "admin",
    },
    actions: {
        async login(credentials: any) {
            this.loading = true;
            try {
                const { data } = await axios.post("/auth/login", credentials);
                this.token = data.access_token;
                localStorage.setItem("token", this.token!);
                await this.fetchUser();
            } finally {
                this.loading = false;
            }
        },
        async fetchUser() {
            if (!this.token) return;
            try {
                const { data } = await axios.get("/auth/me");
                this.user = data;
            } catch (err) {
                this.logout();
            }
        },
        logout() {
            this.user = null;
            this.token = null;
            localStorage.removeItem("token");
        },
    },
});

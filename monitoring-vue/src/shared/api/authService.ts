import axios from "@utils/axios";
import type { AuthResponse } from "@types";

export const authService = {
  async login(credentials: any): Promise<AuthResponse> {
    const { data } = await axios.post("/auth/login", credentials);
    return data;
  },

  async register(userData: any): Promise<AuthResponse> {
    const { data } = await axios.post("/auth/register", userData);
    return data;
  },

  async logout(): Promise<void> {
    // Revoke the token server-side (also kicks sockets opened with it)
    if (localStorage.getItem("token")) {
      try {
        await axios.post("/auth/logout");
      } catch {
        /* token may already be invalid */
      }
    }
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  },

  async getCurrentUser(): Promise<any> {
    const { data } = await axios.get("/auth/me");
    return data;
  },

  async updateProfile(profileData: any): Promise<any> {
    const { data } = await axios.put("/auth/profile", profileData);
    return data;
  },
};

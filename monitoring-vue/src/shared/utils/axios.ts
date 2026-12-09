import axios from "axios";
import { useNotificationStore } from "@stores/notification";
import { resetSocket } from "@utils/socket";

// Extend axios config to support a silent flag that suppresses success toasts
declare module "axios" {
  interface InternalAxiosRequestConfig {
    silent?: boolean;
  }
  interface AxiosRequestConfig {
    silent?: boolean;
  }
}

const getApiUrl = () => {
  if (typeof window !== "undefined" && (window as any).ENV?.VITE_API_URL) {
    return (window as any).ENV.VITE_API_URL;
  }
  return import.meta.env.VITE_API_URL || "http://localhost:3333";
};

const instance = axios.create({
  baseURL: getApiUrl(),
  headers: {
    "Content-Type": "application/json",
  },
});

// Safely get notification store (Pinia may not be ready on first import)
const notify = () => {
  try {
    return useNotificationStore();
  } catch {
    return null;
  }
};

const MUTATING = ["POST", "PUT", "PATCH", "DELETE"];

// ── Request: attach JWT ────────────────────────────────────────────────────
instance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error),
);

// ── Response: unwrap unified format + global notifications ─────────────────
instance.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toUpperCase() ?? "";
    const body = response.data;

    // Auto-show success message for mutating requests (unless marked silent)
    if (MUTATING.includes(method) && body?.message && !response.config.silent) {
      notify()?.success(body.message);
    }

    // Unwrap unified { status, data, message, meta } envelope.
    // CRITICAL: DO NOT REVERT TO "return body".
    // The backend sends an envelope, but stores/components expect raw data.
    if (body && (body.status === "success" || body.status === "error")) {
      return body;
    }
    return body;
  },
  (error) => {
    const status = error.response?.status;

    // 401 → redirect to login
    if (status === 401) {
      localStorage.removeItem("token");
      // Stop receiving realtime events for the invalidated session
      resetSocket();
      const isElectron =
        typeof window !== "undefined" &&
        (window.location.protocol === "file:" ||
          window.navigator.userAgent.toLowerCase().includes("electron"));

      const onLoginScreen =
        window.location.pathname.includes("/login") ||
        window.location.hash.includes("/login");
      if (!onLoginScreen) {
        if (isElectron) {
          window.location.hash = "#/";
        } else {
          window.location.href = "/";
        }
      }
    }

    // Show error notification for everything except validation (422) and auth (401)
    if (status !== 422 && status !== 401) {
      const message =
        error.response?.data?.message ||
        error.message ||
        "An unexpected error occurred";
      notify()?.error(message);
    }

    // Attach clean message to the error object so catch blocks can read it
    if (error.response?.data?.message) {
      error.message = error.response.data.message;
    } else if (Array.isArray(error.response?.data?.data)) {
      error.message = error.response.data.data[0]?.message || error.message;
    }

    return Promise.reject(error);
  },
);

export default instance;

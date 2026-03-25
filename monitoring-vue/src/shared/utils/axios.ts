import axios from "axios";

const instance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3001/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Add a request interceptor to attach the JWT token
instance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Add a response interceptor to handle token expiration and unwrap unified responses
instance.interceptors.response.use(
  (response) => {
    // If the response follows our unified format { status, data, message, meta }
    if (
      response.data &&
      (response.data.status === "success" || response.data.status === "error")
    ) {
      return response.data;
    }
    return response.data;
  },
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login";
      }
    }

    // Try to extract a clean error message from our unified error response
    if (error.response?.data?.message) {
      error.message = error.response.data.message;
    } else if (error.response?.data?.errors) {
      // Handle validation errors if they come as an array
      error.message = error.response.data.errors[0]?.message || error.message;
    }

    return Promise.reject(error);
  },
);

export default instance;

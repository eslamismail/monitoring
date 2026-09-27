import { defineStore } from "pinia";
import { ref } from "vue";
import { socket } from "../utils/socket";

export const useSocketStore = defineStore("socket", () => {
  const isConnected = ref(false);
  const connectionError = ref<string | null>(null);
  let isInitialized = false;

  function initializeSocketListeners() {
    if (isInitialized) return;
    isInitialized = true;

    socket.on("connect", () => {
      isConnected.value = true;
      connectionError.value = null;
      console.log("[Socket] Connected");
    });

    socket.on("disconnect", (reason) => {
      isConnected.value = false;
      console.log(`[Socket] Disconnected: ${reason}`);
    });

    socket.on("connect_error", (err) => {
      isConnected.value = false;
      connectionError.value = err.message;
      console.error("[Socket] Connection Error:", err.message);

      // Prevent infinite reconnection loop on auth failure
      if (err.message && err.message.toLowerCase().includes("auth")) {
        console.warn("[Socket] Authentication failed. Disabling reconnection.");
        socket.disconnect();
      }
    });
  }

  function connect() {
    initializeSocketListeners();

    // Always sync the latest token before attempting any connection
    const token = localStorage.getItem("token") || undefined;
    if (typeof socket.auth !== "object") {
      socket.auth = { token };
    } else {
      (socket.auth as any).token = token;
    }

    if (!socket.connected) {
      socket.connect();
    }
  }

  function disconnect() {
    if (socket.connected) {
      socket.disconnect();
    }
  }

  return {
    isConnected,
    connectionError,
    initializeSocketListeners,
    connect,
    disconnect,
  };
});

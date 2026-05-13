import { defineStore } from 'pinia';
import { ref } from 'vue';
import { socket } from '../utils/socket';

export const useSocketStore = defineStore('socket', () => {
  const isConnected = ref(false);
  const connectionError = ref<string | null>(null);

  function initializeSocketListeners() {
    socket.on('connect', () => {
      isConnected.value = true;
      connectionError.value = null;
      console.log('[Socket] Connected');
    });

    socket.on('disconnect', (reason) => {
      isConnected.value = false;
      console.log(`[Socket] Disconnected: ${reason}`);
    });

    socket.on('connect_error', (err) => {
      isConnected.value = false;
      connectionError.value = err.message;
      console.error('[Socket] Connection Error:', err.message);
    });
  }

  function connect(deviceId?: string | number) {
    const currentDeviceId = (socket.auth as any)?.deviceId;
    const newDeviceId = deviceId ? String(deviceId) : undefined;

    if (currentDeviceId !== newDeviceId) {
      if (socket.connected) {
        socket.disconnect();
      }
      
      if (newDeviceId) {
        socket.auth = { ...(socket.auth as any), deviceId: newDeviceId };
      } else {
        if (socket.auth && typeof socket.auth === 'object') {
          delete (socket.auth as any).deviceId;
        }
      }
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
    disconnect
  };
});

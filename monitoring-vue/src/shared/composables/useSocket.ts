import { onUnmounted } from "vue";
import socket from "@utils/socket";
import { storeToRefs } from "pinia";
import { useSocketStore } from "../stores/socket";

type EventHandler = (...args: any[]) => void;

/**
 * Lifecycle-aware WebSocket composable.
 *
 * All listeners registered via `on()` are automatically removed on
 * component unmount. Rooms are implicitly joined by the backend based on
 * the `deviceId` passed during connection.
 */
export function useSocket() {
  const listeners: { event: string; handler: EventHandler }[] = [];
  
  const socketStore = useSocketStore();
  const { isConnected, connectionError } = storeToRefs(socketStore);

  /** Register a socket event listener — auto-cleaned on unmount */
  const on = (event: string, handler: EventHandler) => {
    socket.on(event, handler);
    listeners.push({ event, handler });
  };

  /** Emit a socket event */
  const emit = (event: string, ...args: any[]) => {
    socket.emit(event, ...args);
  };

  /** Connect the socket (if not already connected or if deviceId changes) */
  const connect = (deviceId?: string | number) => {
    socketStore.connect(deviceId);
  };

  /** Disconnect the socket */
  const disconnect = () => {
    socketStore.disconnect();
  };

  // Cleanup on unmount: remove all listeners
  onUnmounted(() => {
    for (const { event, handler } of listeners) {
      socket.off(event, handler);
    }
    listeners.length = 0;
  });

  return { 
    on, 
    emit, 
    isConnected, 
    connectionError,
    connect, 
    disconnect, 
    socket 
  };
}

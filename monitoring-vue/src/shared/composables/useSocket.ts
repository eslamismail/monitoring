import { onUnmounted } from "vue";
import socket from "@utils/socket";

type EventHandler = (...args: any[]) => void;

/**
 * Lifecycle-aware WebSocket composable.
 *
 * All listeners registered via `on()` are automatically removed on
 * component unmount. Rooms joined via `join()` are automatically left.
 * The server places each connection in `user:{userId}`; use `join()` only for
 * extra streams such as `device.{deviceId}` (allowed only for owned devices).
 */
export function useSocket() {
  const listeners: { event: string; handler: EventHandler }[] = [];
  const rooms: string[] = [];

  /** Register a socket event listener — auto-cleaned on unmount */
  const on = (event: string, handler: EventHandler) => {
    socket.on(event, handler);
    listeners.push({ event, handler });
  };

  /** Emit a socket event */
  const emit = (event: string, ...args: any[]) => {
    socket.emit(event, ...args);
  };

  /** Join a room — auto-left on unmount */
  const join = (room: string) => {
    socket.emit("join", room);
    rooms.push(room);
  };

  /** Leave a room */
  const leave = (room: string) => {
    socket.emit("leave", room);
    const idx = rooms.indexOf(room);
    if (idx !== -1) rooms.splice(idx, 1);
  };

  /** Whether the socket is currently connected */
  const isConnected = () => socket.connected;

  /** Connect the socket (if not already connected) */
  const connect = () => {
    if (!socket.connected) socket.connect();
  };

  /** Disconnect the socket */
  const disconnect = () => {
    socket.disconnect();
  };

  // Cleanup on unmount: remove all listeners, leave all rooms
  onUnmounted(() => {
    for (const { event, handler } of listeners) {
      socket.off(event, handler);
    }
    for (const room of rooms) {
      socket.emit("leave", room);
    }
    listeners.length = 0;
    rooms.length = 0;
  });

  return { on, emit, join, leave, isConnected, connect, disconnect, socket };
}

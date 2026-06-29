import { onUnmounted } from "vue";
import socket from "@utils/socket";
import { storeToRefs } from "pinia";
import { useSocketStore } from "../stores/socket";

type EventHandler = (...args: any[]) => void;

/**
 * Lifecycle-aware WebSocket composable.
 *
 * Provides a clean `join(room).on(event, handler)` pattern.
 * Automatically cleans up listeners and leaves joined rooms on component unmount.
 */
export function useSocket() {
  const listeners: { event: string; handler: EventHandler }[] = [];
  const joinedRooms: string[] = [];

  const socketStore = useSocketStore();
  const { isConnected, connectionError } = storeToRefs(socketStore);

  /** Join a room and return a chainable object for event registration */
  const join = (room: string) => {
    socket.emit("join", room);
    if (!joinedRooms.includes(room)) {
      joinedRooms.push(room);
    }

    const chainable = {
      on: (event: string, handler: EventHandler) => {
        socket.on(event, handler);
        listeners.push({ event, handler });
        return chainable;
      },
    };
    return chainable;
  };

  /** Leave a room */
  const leave = (room: string) => {
    socket.emit("leave", room);
    const idx = joinedRooms.indexOf(room);
    if (idx !== -1) {
      joinedRooms.splice(idx, 1);
    }
  };

  /** Register a global socket event listener — auto-cleaned on unmount */
  const on = (event: string, handler: EventHandler) => {
    socket.on(event, handler);
    listeners.push({ event, handler });
  };

  /** Emit a socket event */
  const emit = (event: string, ...args: any[]) => {
    socket.emit(event, ...args);
  };

  /** Connect the socket */
  const connect = () => {
    socketStore.connect();
  };

  /** Disconnect the socket */
  const disconnect = () => {
    socketStore.disconnect();
  };

  const handleReconnect = () => {
    for (const room of joinedRooms) {
      socket.emit("join", room);
      console.log(`[Socket] Re-joining room on reconnect: ${room}`);
    }
  };

  socket.on("connect", handleReconnect);

  // Cleanup on unmount: remove all listeners and leave joined rooms
  onUnmounted(() => {
    socket.off("connect", handleReconnect);
    for (const { event, handler } of listeners) {
      socket.off(event, handler);
    }
    listeners.length = 0;

    for (const room of joinedRooms) {
      socket.emit("leave", room);
    }
    joinedRooms.length = 0;
  });

  return {
    join,
    leave,
    on,
    emit,
    isConnected,
    connectionError,
    connect,
    disconnect,
    socket,
  };
}

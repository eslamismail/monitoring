import { onUnmounted } from "vue";
import socket from "@utils/socket";
import { storeToRefs } from "pinia";
import { useSocketStore } from "../stores/socket";

type EventHandler = (...args: any[]) => void;

// Global reference counter for rooms across components to avoid child tabs
// unintentionally kicking the socket out of rooms that parent or sibling tabs rely on.
const roomSubscribers = new Map<string, number>();
let isReconnectHandlerAttached = false;

function ensureReconnectHandler() {
  if (isReconnectHandlerAttached) return;
  isReconnectHandlerAttached = true;

  socket.on("connect", () => {
    for (const room of roomSubscribers.keys()) {
      socket.emit("join", room);
      console.log(`[Socket] Re-joining active room on connect: ${room}`);
    }
  });
}

/**
 * Lifecycle-aware WebSocket composable with room reference counting.
 *
 * Provides a clean `join(room).on(event, handler)` pattern.
 * Automatically cleans up listeners and leaves joined rooms on component unmount
 * only when no other active component is subscribed to that room.
 */
export function useSocket() {
  const listeners: { event: string; handler: EventHandler }[] = [];
  const myJoinedRooms = new Set<string>();

  const socketStore = useSocketStore();
  const { isConnected, connectionError } = storeToRefs(socketStore);

  ensureReconnectHandler();

  /** Join a room and return a chainable object for event registration */
  const join = (room: string) => {
    if (!room) {
      return {
        on: (_event: string, _handler: EventHandler) => ({ on: () => {} }),
      };
    }

    if (!myJoinedRooms.has(room)) {
      myJoinedRooms.add(room);
      const currentCount = roomSubscribers.get(room) || 0;
      roomSubscribers.set(room, currentCount + 1);
      if (currentCount === 0) {
        socket.emit("join", room);
      }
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

  /** Leave a room explicitly */
  const leave = (room: string) => {
    if (!room) return;
    if (myJoinedRooms.has(room)) {
      myJoinedRooms.delete(room);
      const currentCount = roomSubscribers.get(room) || 1;
      const newCount = currentCount - 1;
      if (newCount <= 0) {
        roomSubscribers.delete(room);
        socket.emit("leave", room);
      } else {
        roomSubscribers.set(room, newCount);
      }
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

  // Cleanup on unmount: remove all listeners and decrement joined rooms
  onUnmounted(() => {
    for (const { event, handler } of listeners) {
      socket.off(event, handler);
    }
    listeners.length = 0;

    for (const room of myJoinedRooms) {
      const currentCount = roomSubscribers.get(room) || 1;
      const newCount = currentCount - 1;
      if (newCount <= 0) {
        roomSubscribers.delete(room);
        socket.emit("leave", room);
      } else {
        roomSubscribers.set(room, newCount);
      }
    }
    myJoinedRooms.clear();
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

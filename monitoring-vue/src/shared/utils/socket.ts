import { io, type Socket } from "socket.io-client";

const url = import.meta.env.VITE_SOCKET_URL || "http://localhost:3333";

export function readToken(): string | undefined {
  const t = localStorage.getItem("token");
  return t || undefined;
}

/**
 * Singleton Socket.IO client. The server authenticates every connection and
 * auto-joins the socket to `user:{userId}`; subscribe to device rooms only for
 * pages that need `device.{id}` stream.
 */
export const socket: Socket = io(url, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
  auth: {
    token: readToken(),
  },
});

socket.io.on("reconnect_attempt", () => {
  const token = readToken();
  if (socket.auth && typeof socket.auth === 'object') {
    (socket.auth as any).token = token;
  } else {
    socket.auth = { token };
  }
});

export default socket;

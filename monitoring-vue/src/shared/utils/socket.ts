import { io, type Socket } from "socket.io-client";

const getSocketUrl = () => {
  if (typeof window !== "undefined" && (window as any).ENV?.VITE_SOCKET_URL) {
    return (window as any).ENV.VITE_SOCKET_URL;
  }
  return import.meta.env.VITE_SOCKET_URL || "http://localhost:3333";
};

const url = getSocketUrl();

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
  if (socket.auth && typeof socket.auth === "object") {
    (socket.auth as any).token = token;
  } else {
    socket.auth = { token };
  }
});

export default socket;

// Room registry shared with useSocket (rooms re-joined on every reconnect).
export const roomSubscribers = new Map<string, number>();

/**
 * Fully tear down the current socket session: drop the recovery session id
 * (so the server can never restore another user's rooms), forget every
 * subscribed room and disconnect. Call on logout, on 401, and before
 * connecting with a different token.
 */
export function resetSocket() {
  roomSubscribers.clear();
  const s = socket as any;
  s._pid = undefined;
  s._lastOffset = undefined;
  if (socket.connected || s.active) socket.disconnect();
}

/** Reset, then connect with the given (new) token. */
export function reconnectWithToken(token: string | undefined) {
  resetSocket();
  socket.auth = { token };
  if (token) socket.connect();
}

// Server tells us our token expired/was revoked.
socket.on("auth.expired", () => resetSocket());

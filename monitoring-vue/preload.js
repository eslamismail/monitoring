const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('ENV', {
  VITE_API_URL: process.env.VITE_API_URL,
  VITE_SOCKET_URL: process.env.VITE_SOCKET_URL,
});

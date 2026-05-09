import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const src = fileURLToPath(new URL("./src", import.meta.url));
const shared = fileURLToPath(new URL("./src/shared", import.meta.url));

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: true,
    allowedHosts: ["test.monitorapp.app"],
    hmr: {
      host: "test.monitorapp.app",
      protocol: "wss",
    },
  },
  plugins: [vue()],
  resolve: {
    alias: {
      "@": src,
      "@app": fileURLToPath(new URL("./src/app", import.meta.url)),
      "@features": fileURLToPath(new URL("./src/features", import.meta.url)),
      "@shared": shared,
      "@api": fileURLToPath(new URL("./src/shared/api", import.meta.url)),
      "@components": fileURLToPath(
        new URL("./src/shared/components", import.meta.url),
      ),
      "@base": fileURLToPath(
        new URL("./src/shared/components/base", import.meta.url),
      ),
      "@common": fileURLToPath(
        new URL("./src/shared/components/common", import.meta.url),
      ),
      "@types": fileURLToPath(new URL("./src/shared/types", import.meta.url)),
      "@constants": fileURLToPath(
        new URL("./src/shared/constants", import.meta.url),
      ),
      "@stores": fileURLToPath(new URL("./src/shared/stores", import.meta.url)),
      "@utils": fileURLToPath(new URL("./src/shared/utils", import.meta.url)),
      "@composables": fileURLToPath(
        new URL("./src/shared/composables", import.meta.url),
      ),
      "@plugins": fileURLToPath(new URL("./src/shared/plugins", import.meta.url)),
    },
  },
  build: {
    assetsInlineLimit: 0,
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("vuetify")) return "vendor-vuetify";
            if (id.includes("highcharts")) return "vendor-highcharts";
            if (id.includes("chart.js") || id.includes("vue-chartjs"))
              return "vendor-charts";
            if (id.includes("moment")) return "vendor-moment";
            if (id.includes("axios") || id.includes("socket.io-client"))
              return "vendor-network";
            if (
              id.includes("vue") ||
              id.includes("vue-router") ||
              id.includes("pinia")
            )
              return "vendor-core";
            return "vendor";
          }
        },
      },
    },
  },
});

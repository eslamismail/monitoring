import { defineConfig } from "vite";
import laravel from "laravel-vite-plugin";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
    plugins: [
        laravel({
            input: "resources/js/app.js",
            ssr: "resources/js/ssr.js",
            refresh: true,
        }),
        vue({
            template: {
                transformAssetUrls: {
                    base: null,
                    includeAbsolute: false,
                },
            },
        }),
    ],
    build: {
        rollupOptions: {
            output: {
                manualChunks: (id) => {
                    if (id.includes("node_modules")) {
                        if (id.includes("vue") || id.includes("inertiajs")) {
                            return "vendor-vue";
                        }
                        if (id.includes("vuetify") || id.includes("@mdi")) {
                            return "vendor-vuetify";
                        }
                        if (id.includes("highcharts")) {
                            return "vendor-charts";
                        }
                        if (id.includes("moment") || id.includes("axios")) {
                            return "vendor-utils";
                        }
                        return "vendor";
                    }
                },
            },
        },
        chunkSizeWarningLimit: 1000,
    },
    ssr: {
        noExternal: ["vuetify"],
    },
});

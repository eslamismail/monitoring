import "vuetify/styles";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";
import { aliases, mdi } from "vuetify/iconsets/mdi";
import "@mdi/font/css/materialdesignicons.css";

const vuetify = createVuetify({
  components,
  directives,
  theme: {
    defaultTheme: "light",
    themes: {
      dark: {
        dark: true,
        colors: {
          primary: "#6366f1",
          secondary: "#818cf8",
          accent: "#4f46e5",
          error: "#ef4444",
          info: "#3b82f6",
          success: "#10b981",
          warning: "#f59e0b",
          background: "#0f172a",
          surface: "#1e293b",
          "surface-variant": "#334155",
          "on-surface-variant": "#94a3b8",
          "surface-bright": "#475569",
          "surface-light": "#334155",
        },
      },
      light: {
        dark: false,
        colors: {
          primary: "#4f46e5",
          secondary: "#6366f1",
          accent: "#4338ca",
          error: "#ef4444",
          info: "#3b82f6",
          success: "#10b981",
          warning: "#f59e0b",
          background: "#f8fafc",
          surface: "#ffffff",
          "surface-variant": "#f1f5f9",
          "on-surface-variant": "#64748b",
          "surface-bright": "#ffffff",
          "surface-light": "#f8fafc",
        },
      },
    },
  },
  icons: {
    defaultSet: "mdi",
    aliases,
    sets: { mdi },
  },
  defaults: {
    VCard: {
      elevation: 0,
    },
    VBtn: {
      style: "letter-spacing: 0; text-transform: none; font-weight: 600;",
    },
    VTextField: {
      variant: "outlined",
      density: "comfortable",
    },
    VSelect: {
      variant: "outlined",
      density: "comfortable",
    },
    VChip: {
      rounded: "lg",
    },
  },
});

export { vuetify };
export default vuetify;

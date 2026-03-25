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
    defaultTheme: "dark",
    themes: {
      dark: {
        dark: true,
        colors: {
          primary: "#7c6af7",
          secondary: "#a78bfa",
          accent: "#818cf8",
          error: "#f87171",
          info: "#60a5fa",
          success: "#34d399",
          warning: "#fbbf24",
          background: "#0d0d16",
          surface: "#13131f",
          "surface-variant": "#1b1b2b",
          "on-surface-variant": "#a0a0b8",
          "surface-bright": "#22223a",
          "surface-light": "#1b1b2b",
        },
      },
      light: {
        dark: false,
        colors: {
          primary: "#5b4fdc",
          secondary: "#7c3aed",
          accent: "#6366f1",
          error: "#dc2626",
          info: "#2563eb",
          success: "#16a34a",
          warning: "#d97706",
          background: "#f4f5fa",
          surface: "#ffffff",
          "surface-variant": "#f0f1f8",
          "on-surface-variant": "#6b7280",
          "surface-bright": "#ffffff",
          "surface-light": "#f8f9fe",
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

// Vuetify Configuration - Premium Theme
import "vuetify/styles";
import "@mdi/font/css/materialdesignicons.css";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";

const lightTheme = {
    dark: false,
    colors: {
        primary: "#0891B2",
        secondary: "#06B6D4",
        accent: "#22D3EE",
        error: "#EF4444",
        warning: "#F59E0B",
        info: "#3B82F6",
        success: "#10B981",
        background: "#F8FAFC",
        surface: "#FFFFFF",
        "surface-variant": "#F1F5F9",
        "on-primary": "#FFFFFF",
        "on-secondary": "#FFFFFF",
        "on-background": "#0F172A",
        "on-surface": "#1E293B",
        "on-surface-variant": "#475569",
    },
};

const darkTheme = {
    dark: true,
    colors: {
        primary: "#06B6D4",
        secondary: "#22D3EE",
        accent: "#67E8F9",
        error: "#F87171",
        warning: "#FBBF24",
        info: "#60A5FA",
        success: "#34D399",
        background: "#0F172A",
        surface: "#1E293B",
        "surface-variant": "#334155",
        "on-primary": "#0F172A",
        "on-secondary": "#0F172A",
        "on-background": "#F1F5F9",
        "on-surface": "#E2E8F0",
        "on-surface-variant": "#94A3B8",
    },
};

export default createVuetify({
    components,
    directives,
    theme: {
        defaultTheme: "dark",
        themes: {
            light: lightTheme,
            dark: darkTheme,
        },
    },
    defaults: {
        global: {
            ripple: true,
        },
        VBtn: {
            variant: "flat",
            rounded: "lg",
            class: "text-none font-weight-medium",
        },
        VCard: {
            rounded: "xl",
            elevation: 0,
            class: "border",
        },
        VTextField: {
            variant: "outlined",
            density: "comfortable",
            rounded: "lg",
            hideDetails: "auto",
        },
        VSelect: {
            variant: "outlined",
            density: "comfortable",
            rounded: "lg",
            hideDetails: "auto",
        },
        VTextarea: {
            variant: "outlined",
            density: "comfortable",
            rounded: "lg",
        },
        VDataTable: {
            hover: true,
            class: "rounded-lg",
        },
        VChip: {
            rounded: "lg",
            size: "small",
        },
        VAlert: {
            rounded: "lg",
            variant: "tonal",
        },
        VSwitch: {
            color: "primary",
            inset: true,
        },
        VProgressLinear: {
            rounded: true,
            height: 8,
        },
        VList: {
            rounded: "lg",
        },
        VListItem: {
            rounded: "lg",
        },
        VDialog: {
            maxWidth: 500,
        },
        VStepper: {
            flat: true,
        },
    },
});

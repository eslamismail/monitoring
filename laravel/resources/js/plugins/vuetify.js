// Vuetify Configuration — Premium Design System
import "vuetify/styles";
import "@mdi/font/css/materialdesignicons.css";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";

const lightTheme = {
    dark: false,
    colors: {
        primary: "#0284C7", // Sky-600
        secondary: "#7C3AED", // Violet-600
        accent: "#0EA5E9", // Sky-500
        error: "#DC2626", // Red-600
        warning: "#D97706", // Amber-600
        info: "#2563EB", // Blue-600
        success: "#059669", // Emerald-600
        background: "#F8FAFC", // Slate-50
        surface: "#FFFFFF",
        "surface-variant": "#F1F5F9", // Slate-100
        "surface-bright": "#FFFFFF",
        "surface-light": "#F8FAFC",
        "on-primary": "#FFFFFF",
        "on-secondary": "#FFFFFF",
        "on-background": "#0F172A", // Slate-900
        "on-surface": "#1E293B", // Slate-800
        "on-surface-variant": "#64748B", // Slate-500
    },
};

const darkTheme = {
    dark: true,
    colors: {
        primary: "#38BDF8", // Sky-400
        secondary: "#A78BFA", // Violet-400
        accent: "#7DD3FC", // Sky-300
        error: "#F87171", // Red-400
        warning: "#FBBF24", // Amber-400
        info: "#60A5FA", // Blue-400
        success: "#34D399", // Emerald-400
        background: "#0C1222", // Deep navy
        surface: "#162032", // Elevated surface
        "surface-variant": "#1E3048", // Higher elevation
        "surface-bright": "#243B53",
        "surface-light": "#0F1A2E",
        "on-primary": "#0C1222",
        "on-secondary": "#0C1222",
        "on-background": "#E2E8F0", // Slate-200
        "on-surface": "#CBD5E1", // Slate-300
        "on-surface-variant": "#94A3B8", // Slate-400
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
        VNavigationDrawer: {
            elevation: 0,
        },
        VAppBar: {
            elevation: 0,
        },
    },
});

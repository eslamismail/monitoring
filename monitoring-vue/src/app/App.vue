<template>
  <v-app>
    <AppLayout v-if="auth.isAuthenticated" />
    <router-view v-else />
    <AppNotification />
  </v-app>
</template>

<script setup>
import { onMounted } from "vue";
import { useAuthStore } from "@stores/auth";
import { useSettingsStore } from "@stores/settings";
import AppLayout from "@app/layouts/AppLayout.vue";
import AppNotification from "@base/AppNotification.vue";

const auth = useAuthStore();
const settingsStore = useSettingsStore();

onMounted(async () => {
  if (auth.isAuthenticated) {
    if (!auth.user) {
      await auth.fetchUser();
    }
  } else {
    await settingsStore.fetchPublicSettings();
  }
});
</script>

<style>
/* ─── Theme transition ─────────────────────────── */
.theme-transitioning * {
  transition:
    background-color 0.4s ease,
    color 0.4s ease,
    border-color 0.4s ease !important;
}

/* ─── Global base styles ────────────────────────── */
:root {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
}

/* Vuetify overrides */
.v-application {
  font-family: var(--app-font-family, "Inter", system-ui, sans-serif) !important;
}

.v-card {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07) !important;
  border-radius: var(--app-card-border-radius, 8px) !important;
}

.v-btn {
  letter-spacing: 0 !important;
  text-transform: none !important;
  font-weight: 600 !important;
  border-radius: var(--app-btn-border-radius, 8px) !important;
}

.v-text-field .v-field,
.v-select .v-field,
.v-textarea .v-field {
  border-radius: var(--app-input-border-radius, 8px) !important;
}

.v-chip {
  font-weight: 600 !important;
  letter-spacing: 0 !important;
}

.v-data-table {
  font-size: 0.875rem !important;
}

.v-data-table .v-data-table__th {
  font-size: 0.72rem !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.06em !important;
  color: rgba(var(--v-theme-on-surface), 0.4) !important;
}

/* Scrollbar styling */
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.15);
  border-radius: 100px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(var(--v-theme-on-surface), 0.25);
}
</style>

<template>
  <AppLayout v-if="auth.isAuthenticated" />
  <router-view v-else />
</template>

<script setup>
import { onMounted } from "vue";
import { useAuthStore } from "@stores/auth";
import AppLayout from "@app/layouts/AppLayout.vue";

const auth = useAuthStore();

onMounted(async () => {
  if (auth.isAuthenticated && !auth.user) {
    await auth.fetchUser();
  }
});
</script>

<style>
.theme-transitioning * {
  transition:
    background-color 0.5s ease,
    color 0.5s ease !important;
}
</style>

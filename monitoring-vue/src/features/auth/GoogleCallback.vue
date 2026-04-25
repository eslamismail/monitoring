<template>
  <div class="callback-page">
    <div class="callback-card">
      <template v-if="loading">
        <v-progress-circular
          indeterminate
          color="primary"
          size="48"
          class="mb-4"
        />
        <h2 class="text-h6 font-weight-bold">Authenticating...</h2>
        <p class="text-body-2 text-medium-emphasis">
          Completing your secure sign-in
        </p>
      </template>
      <template v-else-if="error">
        <v-icon color="error" size="48" class="mb-4"
          >mdi-alert-circle-outline</v-icon
        >
        <h2 class="text-h6 font-weight-bold">Authentication Failed</h2>
        <p class="text-body-2 text-medium-emphasis mb-6">{{ error }}</p>
        <v-btn color="primary" block @click="redirectToLogin">
          Back to Login
        </v-btn>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@stores/auth";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const loading = ref(true);
const error = ref(null);

const redirectToLogin = () => {
  router.push({ name: "login" });
};

onMounted(async () => {
  const token = route.query.token;

  if (!token) {
    loading.value = false;
    error.value = "Authorization token missing from callback.";
    return;
  }

  try {
    // Manually set the token in the store and fetch user data
    // The auth store should have a method to handle manual token injection
    // or we can just set it and call 'me()'
    await auth.socialLogin(token);
    router.push({ name: "dashboard" });
  } catch (err) {
    loading.value = false;
    error.value = "Failed to synchronize your session. Please try again.";
    console.error("Social login error:", err);
  }
});
</script>

<style scoped>
.callback-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: rgb(var(--v-theme-background));
}

.callback-card {
  width: 100%;
  max-width: 400px;
  padding: 40px;
  text-align: center;
  background: rgb(var(--v-theme-surface));
  border-radius: 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05);
}
</style>

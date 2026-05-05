<template>
  <div class="auth-page">
    <!-- Left panel -->
    <div class="auth-page__brand d-none d-md-flex">
      <div class="auth-page__brand-inner">
        <div class="auth-page__brand-logo">
          <BrandLogo color="white" size="28" />
        </div>
        <h1 class="auth-page__brand-title">Join the<br />Network</h1>
        <p class="auth-page__brand-desc">
          Start monitoring your infrastructure with intelligent SNMP tracking
          and AI-powered insights.
        </p>
        <div class="auth-page__brand-pills">
          <div class="auth-pill">
            <v-icon size="14" class="mr-1">mdi-server-network</v-icon>SNMP v2 &
            v3 support
          </div>
          <div class="auth-pill">
            <v-icon size="14" class="mr-1">mdi-chart-timeline-variant</v-icon
            >Historical metrics
          </div>
          <div class="auth-pill">
            <v-icon size="14" class="mr-1">mdi-bell-ring-outline</v-icon
            >Threshold alerts
          </div>
        </div>
      </div>
      <div class="auth-page__brand-grid"></div>
    </div>

    <!-- Right panel - form -->
    <div class="auth-page__form-panel">
      <div class="auth-form">
        <div class="auth-form__header">
          <div class="auth-form__icon">
            <v-icon color="primary" size="22">mdi-account-plus-outline</v-icon>
          </div>
          <h2 class="auth-form__title">Create account</h2>
          <p class="auth-form__subtitle">Join the monitoring network</p>
        </div>

        <v-form @submit.prevent="handleRegister" :disabled="loading">
          <div class="auth-form__field-group">
            <v-text-field
              v-model="form.name"
              label="Full Name"
              prepend-inner-icon="mdi-account-outline"
              variant="outlined"
              hide-details="auto"
              :error-messages="errors.name"
              class="mb-3"
              required
            />
            <v-text-field
              v-model="form.email"
              label="Email Address"
              prepend-inner-icon="mdi-email-outline"
              type="email"
              variant="outlined"
              hide-details="auto"
              :error-messages="errors.email"
              class="mb-3"
              required
            />
            <v-text-field
              v-model="form.password"
              label="Password"
              prepend-inner-icon="mdi-lock-outline"
              :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
              :type="showPassword ? 'text' : 'password'"
              @click:append-inner="showPassword = !showPassword"
              variant="outlined"
              hide-details="auto"
              :error-messages="errors.password"
              class="mb-3"
              required
            />
            <v-text-field
              v-model="form.password_confirmation"
              label="Confirm Password"
              prepend-inner-icon="mdi-lock-check-outline"
              type="password"
              variant="outlined"
              hide-details="auto"
              class="mb-4"
              required
            />
          </div>

          <v-btn
            type="submit"
            color="primary"
            block
            size="large"
            :loading="loading"
            rounded="lg"
            class="auth-form__submit"
            elevation="0"
          >
            Create Account
          </v-btn>
        </v-form>

        <div class="auth-form__social-divider">
          <span class="auth-form__social-divider-text">or continue with</span>
        </div>

        <v-btn
          block
          variant="outlined"
          size="large"
          rounded="lg"
          class="auth-form__google-btn"
          @click="handleGoogleLogin"
          :disabled="loading"
        >
          <template v-slot:prepend>
            <v-icon color="error">mdi-google</v-icon>
          </template>
          Google
        </v-btn>

        <div class="auth-form__footer">
          <span class="auth-form__footer-text">Already have an account?</span>
          <router-link to="/login" class="auth-form__footer-link"
            >Sign in</router-link
          >
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive } from "vue";
import { useRouter } from "vue-router";
import axios from "@utils/axios";
import BrandLogo from "@shared/components/BrandLogo.vue";

const router = useRouter();
const loading = ref(false);
const showPassword = ref(false);
const errors = ref({});

const form = reactive({
  name: "",
  email: "",
  password: "",
  password_confirmation: "",
});

const handleRegister = async () => {
  loading.value = true;
  errors.value = {};
  try {
    await axios.post("/auth/register", form);
    router.push({ name: "login" });
  } catch (err) {
    if (err.response?.status === 422) {
      errors.value = err.response.data.errors;
    } else {
    }
  } finally {
    loading.value = false;
  }
};
const handleGoogleLogin = () => {
  // Redirect to backend OAuth route
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3333";
  window.location.href = `${apiUrl}/auth/google/redirect`;
};
</script>

<style scoped>
.auth-page {
  display: flex;
  min-height: 100vh;
  background: rgb(var(--v-theme-background));
}

.auth-page__brand {
  flex: 1;
  position: relative;
  background: linear-gradient(135deg, #1a1040 0%, #0d0d20 50%, #0a0a18 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 48px;
}

.auth-page__brand-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(124, 106, 247, 0.06) 1px, transparent 1px),
    linear-gradient(90deg, rgba(124, 106, 247, 0.06) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at center, black 40%, transparent 80%);
}

.auth-page__brand-inner {
  position: relative;
  z-index: 1;
  max-width: 380px;
}

.auth-page__brand-logo {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: rgba(124, 106, 247, 0.25);
  border: 1px solid rgba(124, 106, 247, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 32px;
}

.auth-page__brand-title {
  font-size: 2rem;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.2;
  letter-spacing: -0.03em;
  margin-bottom: 16px;
}

.auth-page__brand-desc {
  font-size: 0.95rem;
  color: rgba(255, 255, 255, 0.45);
  line-height: 1.7;
  margin-bottom: 36px;
}

.auth-page__brand-pills {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.auth-pill {
  display: inline-flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.8rem;
  font-weight: 500;
  padding: 7px 14px;
  border-radius: 100px;
  width: fit-content;
}

.auth-page__form-panel {
  width: 100%;
  max-width: 480px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 32px;
}

@media (max-width: 960px) {
  .auth-page__form-panel {
    max-width: 100%;
  }
}

.auth-form {
  width: 100%;
  max-width: 380px;
}

.auth-form__header {
  margin-bottom: 32px;
}

.auth-form__icon {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}

.auth-form__title {
  font-size: 1.6rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: rgba(var(--v-theme-on-surface), 0.95);
  margin-bottom: 6px;
}

.auth-form__subtitle {
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.auth-form__field-group {
  margin-bottom: 4px;
}

.auth-form__submit {
  font-weight: 700 !important;
  font-size: 0.95rem !important;
  letter-spacing: 0 !important;
  text-transform: none !important;
  height: 48px !important;
}

.auth-form__social-divider {
  position: relative;
  text-align: center;
  margin: 24px 0;
}

.auth-form__social-divider::before {
  content: "";
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.1);
  z-index: 0;
}

.auth-form__social-divider-text {
  position: relative;
  z-index: 1;
  background: rgb(var(--v-theme-background));
  padding: 0 12px;
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.3);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.auth-form__google-btn {
  font-weight: 600 !important;
  font-size: 0.9rem !important;
  text-transform: none !important;
  height: 48px !important;
  border-color: rgba(var(--v-theme-on-surface), 0.1) !important;
}

.auth-form__google-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.02);
  border-color: rgba(var(--v-theme-on-surface), 0.2) !important;
}

.auth-form__footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 24px;
}

.auth-form__footer-text {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.auth-form__footer-link {
  font-size: 0.875rem;
  font-weight: 700;
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
}

.auth-form__footer-link:hover {
  text-decoration: underline;
}
</style>

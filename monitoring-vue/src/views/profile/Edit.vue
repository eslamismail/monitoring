<script setup>
import { ref, reactive, onMounted } from "vue";
import PageHeader from "../../components/PageHeader.vue";
import axios from "../../utils/axios";
import { useAuthStore } from "../../stores/auth";

const authStore = useAuthStore();
const processing = ref(false);
const errors = ref({});
const success = ref(false);
const errorMessage = ref("");

// ─── Profile Form ────────────────────────────────────────────────────
const form = reactive({
  name: "",
  email: "",
});

// ─── Password Form ───────────────────────────────────────────────────
const passwordForm = reactive({
  password: "",
  password_confirmation: "",
});
const passwordProcessing = ref(false);
const passwordErrors = ref({});
const passwordSuccess = ref(false);
const showPassword = ref(false);
const showConfirmPassword = ref(false);

onMounted(async () => {
  // Ensure user data is loaded
  if (!authStore.user) {
    await authStore.fetchUser();
  }
  if (authStore.user) {
    form.name = authStore.user.name;
    form.email = authStore.user.email;
  }
});

const updateProfile = async () => {
  processing.value = true;
  errors.value = {};
  success.value = false;
  errorMessage.value = "";
  try {
    const { data } = await axios.put("/auth/profile", form);
    authStore.user = data;
    success.value = true;
    setTimeout(() => (success.value = false), 4000);
  } catch (err) {
    if (err.response?.status === 422) {
      errors.value = err.response.data.errors || {};
    } else {
      errorMessage.value = err.response?.data?.message || "Update failed";
    }
  } finally {
    processing.value = false;
  }
};

const updatePassword = async () => {
  passwordProcessing.value = true;
  passwordErrors.value = {};
  passwordSuccess.value = false;
  errorMessage.value = "";
  try {
    await axios.put("/auth/profile", {
      password: passwordForm.password,
      password_confirmation: passwordForm.password_confirmation,
    });
    passwordSuccess.value = true;
    passwordForm.password = "";
    passwordForm.password_confirmation = "";
    setTimeout(() => (passwordSuccess.value = false), 4000);
  } catch (err) {
    if (err.response?.status === 422) {
      passwordErrors.value = err.response.data.errors || {};
    } else {
      errorMessage.value =
        err.response?.data?.message || "Password update failed";
    }
  } finally {
    passwordProcessing.value = false;
  }
};
</script>

<template>
  <div>
    <PageHeader
      title="Profile Settings"
      subtitle="Manage your account information and security"
    />

    <v-alert
      v-if="errorMessage"
      type="error"
      variant="tonal"
      class="mb-6"
      closable
      @click:close="errorMessage = ''"
    >
      {{ errorMessage }}
    </v-alert>

    <v-row>
      <!-- Profile Information Card -->
      <v-col cols="12" md="6">
        <v-card class="h-100">
          <v-card-title class="d-flex align-center px-6 pt-6">
            <v-avatar color="primary" variant="tonal" class="mr-3" size="36">
              <v-icon size="18">mdi-account-outline</v-icon>
            </v-avatar>
            <div>
              <div class="text-body-1 font-weight-bold">
                Profile Information
              </div>
              <div class="text-caption text-medium-emphasis">
                Update your name and email address
              </div>
            </div>
          </v-card-title>

          <v-card-text class="px-6 pt-4">
            <v-form @submit.prevent="updateProfile">
              <v-text-field
                v-model="form.name"
                label="Full Name"
                prepend-inner-icon="mdi-account-outline"
                :error-messages="errors.name"
                variant="outlined"
                class="mb-2"
              />
              <v-text-field
                v-model="form.email"
                label="Email Address"
                type="email"
                prepend-inner-icon="mdi-email-outline"
                :error-messages="errors.email"
                variant="outlined"
              />

              <v-alert
                v-if="success"
                type="success"
                variant="tonal"
                class="mt-4"
              >
                Profile updated successfully!
              </v-alert>

              <div class="d-flex justify-end mt-6">
                <v-btn
                  color="primary"
                  type="submit"
                  :loading="processing"
                  prepend-icon="mdi-content-save"
                >
                  Save Changes
                </v-btn>
              </div>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>

      <!-- Change Password Card -->
      <v-col cols="12" md="6">
        <v-card class="h-100">
          <v-card-title class="d-flex align-center px-6 pt-6">
            <v-avatar color="warning" variant="tonal" class="mr-3" size="36">
              <v-icon size="18">mdi-lock-outline</v-icon>
            </v-avatar>
            <div>
              <div class="text-body-1 font-weight-bold">Change Password</div>
              <div class="text-caption text-medium-emphasis">
                Ensure your account uses a strong password
              </div>
            </div>
          </v-card-title>

          <v-card-text class="px-6 pt-4">
            <v-form @submit.prevent="updatePassword">
              <v-text-field
                v-model="passwordForm.password"
                label="New Password"
                :type="showPassword ? 'text' : 'password'"
                prepend-inner-icon="mdi-lock-outline"
                :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
                @click:append-inner="showPassword = !showPassword"
                :error-messages="passwordErrors.password"
                variant="outlined"
                class="mb-2"
                hint="Minimum 4 characters"
              />
              <v-text-field
                v-model="passwordForm.password_confirmation"
                label="Confirm New Password"
                :type="showConfirmPassword ? 'text' : 'password'"
                prepend-inner-icon="mdi-lock-check-outline"
                :append-inner-icon="
                  showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye'
                "
                @click:append-inner="showConfirmPassword = !showConfirmPassword"
                :error-messages="passwordErrors.password_confirmation"
                variant="outlined"
              />

              <v-alert
                v-if="passwordSuccess"
                type="success"
                variant="tonal"
                class="mt-4"
              >
                Password updated successfully!
              </v-alert>

              <div class="d-flex justify-end mt-6">
                <v-btn
                  color="warning"
                  type="submit"
                  :loading="passwordProcessing"
                  :disabled="
                    !passwordForm.password ||
                    !passwordForm.password_confirmation
                  "
                  prepend-icon="mdi-lock-reset"
                >
                  Update Password
                </v-btn>
              </div>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<template>
    <v-container
        fluid
        fill-height
        class="d-flex align-center justify-center bg-background py-16"
    >
        <v-card
            width="100%"
            max-width="400"
            elevation="12"
            class="rounded-xl pa-6 border"
        >
            <div class="text-center mb-8">
                <v-icon color="primary" size="48" class="mb-4"
                    >mdi-monitor-cellphone</v-icon
                >
                <h1 class="text-h5 font-weight-bold">Welcome Back</h1>
                <p class="text-body-2 text-medium-emphasis">
                    Sign in to your monitoring account
                </p>
            </div>

            <v-form @submit.prevent="handleLogin" :disabled="auth.loading">
                <v-text-field
                    v-model="form.email"
                    label="Email Address"
                    prepend-inner-icon="mdi-email-outline"
                    type="email"
                    variant="outlined"
                    class="mb-2"
                    required
                />
                <v-text-field
                    v-model="form.password"
                    label="Password"
                    prepend-inner-icon="mdi-lock-outline"
                    :append-inner-icon="
                        showPassword ? 'mdi-eye-off' : 'mdi-eye'
                    "
                    :type="showPassword ? 'text' : 'password'"
                    @click:append-inner="showPassword = !showPassword"
                    variant="outlined"
                    class="mb-4"
                    required
                />

                <v-alert
                    v-if="error"
                    type="error"
                    variant="tonal"
                    density="compact"
                    class="mb-4"
                >
                    {{ error }}
                </v-alert>

                <v-btn
                    type="submit"
                    color="primary"
                    block
                    size="large"
                    :loading="auth.loading"
                    class="rounded-lg font-weight-bold"
                >
                    Sign In
                </v-btn>
            </v-form>

            <div class="text-center mt-6">
                <span class="text-body-2 text-medium-emphasis"
                    >Don't have an account?</span
                >
                <router-link
                    to="/register"
                    class="text-primary text-decoration-none font-weight-bold ml-1"
                    >Register</router-link
                >
            </div>
        </v-card>
    </v-container>
</template>

<script setup>
import { ref, reactive } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../../stores/auth";

const auth = useAuthStore();
const router = useRouter();

const form = reactive({
    email: "",
    password: "",
});

const showPassword = ref(false);
const error = ref("");

const handleLogin = async () => {
    error.value = "";
    try {
        await auth.login(form);
        router.push({ name: "dashboard" });
    } catch (err) {
        error.value =
            err.response?.data?.message ||
            "Login failed. Please check your credentials.";
    }
};
</script>

<template>
    <v-container
        fluid
        fill-height
        class="d-flex align-center justify-center bg-background py-16"
    >
        <v-card
            width="100%"
            max-width="450"
            elevation="12"
            class="rounded-xl pa-6 border"
        >
            <div class="text-center mb-8">
                <v-icon color="primary" size="48" class="mb-4"
                    >mdi-account-plus-outline</v-icon
                >
                <h1 class="text-h5 font-weight-bold">Create Account</h1>
                <p class="text-body-2 text-medium-emphasis">
                    Join the monitoring network
                </p>
            </div>

            <v-form @submit.prevent="handleRegister" :disabled="loading">
                <v-text-field
                    v-model="form.name"
                    label="Full Name"
                    prepend-inner-icon="mdi-account-outline"
                    variant="outlined"
                    class="mb-2"
                    :error-messages="errors.name"
                    required
                />
                <v-text-field
                    v-model="form.email"
                    label="Email Address"
                    prepend-inner-icon="mdi-email-outline"
                    type="email"
                    variant="outlined"
                    class="mb-2"
                    :error-messages="errors.email"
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
                    class="mb-2"
                    :error-messages="errors.password"
                    required
                />
                <v-text-field
                    v-model="form.password_confirmation"
                    label="Confirm Password"
                    prepend-inner-icon="mdi-lock-check-outline"
                    variant="outlined"
                    class="mb-4"
                    required
                />

                <v-btn
                    type="submit"
                    color="primary"
                    block
                    size="large"
                    :loading="loading"
                    class="rounded-lg font-weight-bold"
                    >Register</v-btn
                >
            </v-form>

            <div class="text-center mt-6">
                <span class="text-body-2 text-medium-emphasis"
                    >Already have an account?</span
                >
                <router-link
                    to="/login"
                    class="text-primary text-decoration-none font-weight-bold ml-1"
                    >Sign In</router-link
                >
            </div>
        </v-card>
    </v-container>
</template>

<script setup>
import { ref, reactive } from "vue";
import { useRouter } from "vue-router";
import axios from "../../utils/axios";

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
            console.error("Registration failed:", err);
        }
    } finally {
        loading.value = false;
    }
};
</script>

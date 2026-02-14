<script setup>
import { Head, useForm } from "@inertiajs/vue3";
import { useTheme } from "vuetify";
import { onMounted } from "vue";

defineProps({
    canResetPassword: {
        type: Boolean,
    },
    status: {
        type: String,
    },
});

const theme = useTheme();

onMounted(() => {
    // Set dark theme for login
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme) {
        if (typeof theme.change === "function") {
            theme.change(savedTheme);
        } else {
            theme.global.name.value = savedTheme;
        }
    }
});

const form = useForm({
    email: "",
    password: "",
    remember: false,
});

const submit = () => {
    form.post(route("login"), {
        onFinish: () => form.reset("password"),
    });
};

const toggleTheme = () => {
    const newTheme = theme.global.current.value.dark ? "light" : "dark";
    if (typeof theme.change === "function") {
        theme.change(newTheme);
    } else {
        theme.global.name.value = newTheme;
    }
    localStorage.setItem("theme", newTheme);
};
</script>

<template>
    <Head title="Log in" />

    <v-app>
        <v-main
            class="d-flex align-center justify-center"
            style="min-height: 100vh"
        >
            <!-- Background -->
            <div class="login-background"></div>

            <!-- Theme Toggle -->
            <v-btn
                icon
                variant="text"
                class="position-fixed"
                style="top: 16px; right: 16px; z-index: 10"
                @click="toggleTheme"
            >
                <v-icon>{{
                    theme.global.current.value.dark
                        ? "mdi-weather-sunny"
                        : "mdi-weather-night"
                }}</v-icon>
            </v-btn>

            <v-container fluid class="pa-4">
                <v-row justify="center" align="center">
                    <v-col cols="12" sm="8" md="6" lg="4" xl="3">
                        <!-- Logo & Title -->
                        <div class="text-center mb-8">
                            <v-avatar
                                color="transparent"
                                size="80"
                                class="mb-4"
                            >
                                <img
                                    src="/img/logo.svg"
                                    alt="Logo"
                                    height="80"
                                    width="80"
                                />
                            </v-avatar>
                            <h1 class="text-h4 font-weight-bold mb-2">
                                SNMP Monitor
                            </h1>
                            <p class="text-body-2 text-medium-emphasis">
                                Sign in to your account
                            </p>
                        </div>

                        <!-- Login Card -->
                        <v-card class="pa-6 pa-md-8" elevation="8">
                            <v-card-text class="pa-0">
                                <!-- Status Message -->
                                <v-alert
                                    v-if="status"
                                    type="success"
                                    variant="tonal"
                                    class="mb-6"
                                >
                                    {{ status }}
                                </v-alert>

                                <form @submit.prevent="submit">
                                    <!-- Email -->
                                    <v-text-field
                                        v-model="form.email"
                                        label="Email Address"
                                        type="email"
                                        prepend-inner-icon="mdi-email-outline"
                                        autocomplete="username"
                                        autofocus
                                        required
                                        :error-messages="form.errors.email"
                                        class="mb-4"
                                    />

                                    <!-- Password -->
                                    <v-text-field
                                        v-model="form.password"
                                        label="Password"
                                        type="password"
                                        prepend-inner-icon="mdi-lock-outline"
                                        autocomplete="current-password"
                                        required
                                        :error-messages="form.errors.password"
                                        class="mb-2"
                                    />

                                    <!-- Remember & Forgot -->
                                    <div
                                        class="d-flex align-center justify-space-between mb-6"
                                    >
                                        <v-checkbox
                                            v-model="form.remember"
                                            label="Remember me"
                                            color="primary"
                                            density="compact"
                                            hide-details
                                        />
                                        <a
                                            v-if="canResetPassword"
                                            :href="route('password.request')"
                                            class="text-caption text-primary text-decoration-none"
                                        >
                                            Forgot password?
                                        </a>
                                    </div>

                                    <!-- Submit Button -->
                                    <v-btn
                                        type="submit"
                                        color="primary"
                                        size="large"
                                        block
                                        :loading="form.processing"
                                    >
                                        <v-icon start>mdi-login</v-icon>
                                        Sign In
                                    </v-btn>
                                </form>
                            </v-card-text>
                        </v-card>

                        <!-- Footer -->
                        <div
                            class="text-center mt-6 text-caption text-medium-emphasis"
                        >
                            <v-icon size="14" class="mr-1"
                                >mdi-shield-check</v-icon
                            >
                            Secure network monitoring platform
                        </div>
                    </v-col>
                </v-row>
            </v-container>
        </v-main>
    </v-app>
</template>

<style scoped>
.login-background {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: linear-gradient(
        135deg,
        rgba(6, 182, 212, 0.1) 0%,
        rgba(15, 23, 42, 0.95) 100%
    );
    z-index: -1;
}

.v-theme--light .login-background {
    background: linear-gradient(
        135deg,
        rgba(6, 182, 212, 0.05) 0%,
        rgba(248, 250, 252, 0.95) 100%
    );
}
</style>

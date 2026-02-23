<script setup>
import { Head, Link, useForm } from "@inertiajs/vue3";
import { useTheme } from "vuetify";
import { onMounted } from "vue";

const theme = useTheme();

onMounted(() => {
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
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
});

const submit = () => {
    form.post(route("register"), {
        onFinish: () => form.reset("password", "password_confirmation"),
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
    <Head title="Register" />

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
                                color="primary"
                                size="80"
                                class="mb-4 elevation-4"
                            >
                                <v-icon size="40">mdi-network</v-icon>
                            </v-avatar>
                            <h1 class="text-h4 font-weight-bold mb-2">
                                Create Account
                            </h1>
                            <p class="text-body-2 text-medium-emphasis">
                                Get started with SNMP Monitor
                            </p>
                        </div>

                        <!-- Register Card -->
                        <v-card class="pa-6 pa-md-8" elevation="8">
                            <v-card-text class="pa-0">
                                <form @submit.prevent="submit">
                                    <!-- Name -->
                                    <v-text-field
                                        v-model="form.name"
                                        label="Full Name"
                                        prepend-inner-icon="mdi-account-outline"
                                        autocomplete="name"
                                        autofocus
                                        required
                                        :error-messages="form.errors.name"
                                        class="mb-4"
                                    />

                                    <!-- Email -->
                                    <v-text-field
                                        v-model="form.email"
                                        label="Email Address"
                                        type="email"
                                        prepend-inner-icon="mdi-email-outline"
                                        autocomplete="username"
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
                                        autocomplete="new-password"
                                        required
                                        :error-messages="form.errors.password"
                                        class="mb-4"
                                    />

                                    <!-- Confirm Password -->
                                    <v-text-field
                                        v-model="form.password_confirmation"
                                        label="Confirm Password"
                                        type="password"
                                        prepend-inner-icon="mdi-lock-check-outline"
                                        autocomplete="new-password"
                                        required
                                        :error-messages="
                                            form.errors.password_confirmation
                                        "
                                        class="mb-6"
                                    />

                                    <!-- Submit Button -->
                                    <v-btn
                                        type="submit"
                                        color="primary"
                                        size="large"
                                        block
                                        :loading="form.processing"
                                    >
                                        <v-icon start>mdi-account-plus</v-icon>
                                        Create Account
                                    </v-btn>
                                </form>

                                <v-divider class="my-6" />

                                <!-- Login Link -->
                                <div class="text-center">
                                    <span
                                        class="text-body-2 text-medium-emphasis"
                                        >Already have an account?</span
                                    >
                                    <Link
                                        :href="route('login')"
                                        class="text-body-2 text-primary text-decoration-none ml-1 font-weight-medium"
                                    >
                                        Sign in
                                    </Link>
                                </div>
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

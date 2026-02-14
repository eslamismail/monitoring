<script setup>
import { Head, Link } from "@inertiajs/vue3";
import { useTheme } from "vuetify";
import { ref } from "vue";

defineProps({
    canLogin: Boolean,
    canRegister: Boolean,
});

const theme = useTheme();

const features = [
    {
        icon: "mdi-monitor-dashboard",
        title: "Real-time Monitoring",
        text: "Visualize your network performance with live updates on CPU, memory, and disk usage.",
    },
    {
        icon: "mdi-bell-alert",
        title: "Instant Alerts",
        text: "Get notified immediately via sound and visual cues when critical thresholds are breached.",
    },
    {
        icon: "mdi-server-network",
        title: "Device Management",
        text: "Easily manage and organize your network devices with support for SNMP protocols.",
    },
    {
        icon: "mdi-chart-line",
        title: "Historical Data",
        text: "Analyze trends over time with detailed charts and historical metrics reporting.",
    },
];
</script>

<template>
    <Head title="Welcome" />

    <v-app>
        <v-main>
            <!-- Hero Section -->
            <div
                class="hero-section d-flex align-center justify-center text-center px-4"
            >
                <v-container>
                    <v-row justify="center">
                        <v-col cols="12" md="10" lg="8">
                            <v-avatar
                                color="transparent"
                                size="120"
                                class="mb-6 elevation-10 rounded-circle bg-surface"
                            >
                                <img
                                    src="/img/logo.svg"
                                    alt="App Logo"
                                    width="100"
                                    height="100"
                                />
                            </v-avatar>

                            <h1
                                class="text-h2 text-md-h1 font-weight-bold mb-4 text-white"
                            >
                                SNMP Monitor
                            </h1>

                            <p
                                class="text-h5 text-md-h4 text-medium-emphasis mb-8 text-white opacity-90"
                            >
                                Comprehensive Network Monitoring Solution
                            </p>

                            <div class="d-flex justify-center gap-4 flex-wrap">
                                <template v-if="$page.props.auth.user">
                                    <Link :href="route('dashboard')">
                                        <v-btn
                                            size="x-large"
                                            color="primary"
                                            prepend-icon="mdi-view-dashboard"
                                            elevation="4"
                                        >
                                            Go to Dashboard
                                        </v-btn>
                                    </Link>
                                </template>
                                <template v-else>
                                    <Link :href="route('login')">
                                        <v-btn
                                            size="x-large"
                                            color="primary"
                                            prepend-icon="mdi-login"
                                            elevation="4"
                                            class="mr-4"
                                        >
                                            Log in
                                        </v-btn>
                                    </Link>
                                    <Link
                                        v-if="canRegister"
                                        :href="route('register')"
                                    >
                                        <v-btn
                                            size="x-large"
                                            variant="tonal"
                                            color="white"
                                            prepend-icon="mdi-account-plus"
                                        >
                                            Register
                                        </v-btn>
                                    </Link>
                                </template>
                            </div>
                        </v-col>
                    </v-row>
                </v-container>
            </div>

            <!-- Features Section -->
            <v-container class="py-16">
                <v-row>
                    <v-col cols="12" class="text-center mb-8">
                        <h2 class="text-h3 font-weight-bold">
                            Why Choose SNMP Monitor?
                        </h2>
                        <div class="text-subtitle-1 text-medium-emphasis mt-2">
                            Powerful tools to keep your infrastructure running
                            smoothly
                        </div>
                    </v-col>
                </v-row>

                <v-row>
                    <v-col
                        v-for="(feature, i) in features"
                        :key="i"
                        cols="12"
                        md="6"
                        lg="3"
                    >
                        <v-card
                            height="100%"
                            elevation="2"
                            class="pt-4 text-center"
                        >
                            <v-avatar
                                color="primary"
                                size="64"
                                variant="tonal"
                                class="mb-4"
                            >
                                <v-icon size="32">{{ feature.icon }}</v-icon>
                            </v-avatar>
                            <v-card-title>{{ feature.title }}</v-card-title>
                            <v-card-text>{{ feature.text }}</v-card-text>
                        </v-card>
                    </v-col>
                </v-row>
            </v-container>

            <!-- Footer -->
            <v-footer
                class="bg-grey-darken-4 text-center d-flex flex-column py-6"
            >
                <div class="d-flex align-center gap-2 mb-2">
                    <img
                        src="/img/logo.svg"
                        alt="Logo"
                        width="24"
                        height="24"
                    />
                    <strong>SNMP Monitor</strong>
                </div>
                <div class="text-caption text-grey">
                    &copy; {{ new Date().getFullYear() }} - Open Source Network
                    Monitoring
                </div>
            </v-footer>
        </v-main>
    </v-app>
</template>

<style scoped>
.hero-section {
    min-height: 80vh;
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
    position: relative;
    overflow: hidden;
}

.hero-section::before {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: radial-gradient(
        circle at 50% 50%,
        rgba(6, 182, 212, 0.15) 0%,
        transparent 70%
    );
}
</style>

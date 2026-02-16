<script setup>
import { ref, computed, onMounted } from "vue";
import { Link, usePage, router } from "@inertiajs/vue3";
import { useTheme } from "vuetify";

const theme = useTheme();
const drawer = ref(true);
const rail = ref(false);

const page = usePage();
const user = computed(() => page.props.auth?.user);
const currentTime = ref("");
const soundEnabled = ref(
    typeof window !== "undefined" &&
        localStorage.getItem("sound_notifications") !== "false",
);

// Global Alert State
const alertSnackbar = ref({
    show: false,
    message: "",
    color: "error",
    timeout: 6000,
    severity: "info",
    device: "",
});

const notificationCount = ref(page.props.stats?.activeIncidents || 0);

const toggleTheme = () => {
    const newTheme = theme.global.current.value.dark ? "light" : "dark";
    if (typeof theme.change === "function") {
        theme.change(newTheme);
    } else {
        theme.global.name.value = newTheme;
    }
    localStorage.setItem("theme", newTheme);
};

const toggleSound = () => {
    soundEnabled.value = !soundEnabled.value;
    localStorage.setItem("sound_notifications", soundEnabled.value);
};

const playNotificationSound = () => {
    if (!soundEnabled.value) return;

    try {
        const audio = new Audio(
            "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3",
        );
        audio.volume = 0.5;
        audio
            .play()
            .catch((e) =>
                console.warn("Audio playback blocked by browser:", e),
            );
    } catch (error) {
        console.error("Failed to play notification sound:", error);
    }
};

// Load saved theme
onMounted(() => {
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme) {
        if (typeof theme.change === "function") {
            theme.change(savedTheme);
        } else {
            theme.global.name.value = savedTheme;
        }
    }

    // Update time every minute
    updateTime();
    setInterval(updateTime, 60000);

    // Subscribe to global dashboard channel
    if (window.Echo) {
        window.Echo.private("dashboard")
            .listen(".alert.triggered", (e) => {
                showGlobalAlert(e);
            })
            .listen(".metrics.updated", (e) => {
                // Handle critical status changes globally (e.g. server goes offline)
                if (e.status === "offline") {
                    showGlobalStatusAlert(e);
                }
            });
    }
});

const showGlobalAlert = (event) => {
    alertSnackbar.value = {
        show: true,
        message: event.message,
        color: event.severity === "critical" ? "error" : "warning",
        severity: event.severity,
        device: event.device_name,
        timeout: 8000,
    };
    notificationCount.value++;
    playNotificationSound();
};

const showGlobalStatusAlert = (event) => {
    alertSnackbar.value = {
        show: true,
        message: `Device ${event.device_name} is now ${event.status}`,
        color: "grey-darken-3",
        severity: "offline",
        device: event.device_name,
        timeout: 6000,
    };
};

const updateTime = () => {
    currentTime.value = new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
};

const navItems = computed(() => {
    const items = [
        {
            title: "Dashboard",
            icon: "mdi-view-dashboard-outline",
            activeIcon: "mdi-view-dashboard",
            route: "dashboard",
        },
        {
            title: "Devices",
            icon: "mdi-server-outline",
            activeIcon: "mdi-server",
            route: "devices.index",
        },
        {
            title: "Alerts",
            icon: "mdi-bell-outline",
            activeIcon: "mdi-bell",
            route: "alerts.index",
        },
        {
            title: "Device Groups",
            icon: "mdi-folder-outline",
            activeIcon: "mdi-folder",
            route: "device-groups.index",
        },
        {
            title: "Incidents",
            icon: "mdi-alert-circle-outline",
            activeIcon: "mdi-alert-circle",
            route: "incidents.index",
        },
    ];

    if (page.props.auth?.roles?.includes("admin")) {
        items.push({
            title: "Users",
            icon: "mdi-account-group-outline",
            activeIcon: "mdi-account-group",
            route: "users.index",
        });
    }

    return items;
});

const isActive = (routeName) => {
    return (
        route().current(routeName) ||
        route().current(routeName.replace(".index", ".*"))
    );
};

const logout = () => {
    router.post(route("logout"));
};
</script>

<template>
    <v-app>
        <!-- App Bar -->
        <v-app-bar elevation="0" class="border-b">
            <v-app-bar-nav-icon @click="drawer = !drawer" class="d-lg-none" />

            <v-toolbar-title class="d-flex align-center">
                <div class="d-flex align-center px-2">
                    <v-avatar color="transparent" size="36" class="mr-3">
                        <img
                            src="/img/logo.svg"
                            alt="Logo"
                            height="36"
                            width="36"
                        />
                    </v-avatar>
                    <div>
                        <span class="font-weight-bold text-body-1"
                            >SNMP Monitor</span
                        >
                        <div
                            class="text-caption text-medium-emphasis d-none d-sm-block"
                        >
                            Network Monitoring System
                        </div>
                    </div>
                </div>
            </v-toolbar-title>

            <v-spacer />

            <!-- Current Time -->
            <div
                class="text-body-2 text-medium-emphasis d-none d-md-flex align-center mr-4"
            >
                <v-icon size="16" class="mr-1">mdi-clock-outline</v-icon>
                {{ currentTime }}
            </div>

            <!-- Sound Toggle -->
            <v-btn
                icon
                variant="text"
                class="mr-2"
                @click="toggleSound"
                :color="soundEnabled ? 'primary' : 'grey'"
            >
                <v-icon>
                    {{ soundEnabled ? "mdi-volume-high" : "mdi-volume-off" }}
                </v-icon>
                <v-tooltip activator="parent" location="bottom">
                    {{ soundEnabled ? "Mute Sounds" : "Enable Sounds" }}
                </v-tooltip>
            </v-btn>

            <!-- Theme Toggle -->
            <v-btn icon variant="text" @click="toggleTheme" class="mr-2">
                <v-icon>{{
                    theme.global.current.value.dark
                        ? "mdi-weather-sunny"
                        : "mdi-weather-night"
                }}</v-icon>
                <v-tooltip activator="parent" location="bottom">
                    Switch to
                    {{ theme.global.current.value.dark ? "light" : "dark" }}
                    mode
                </v-tooltip>
            </v-btn>

            <!-- Notifications -->
            <v-btn
                icon
                variant="text"
                class="mr-2"
                @click="router.visit(route('incidents.index'))"
            >
                <v-badge
                    :color="notificationCount > 0 ? 'error' : 'grey'"
                    :content="notificationCount"
                    :model-value="notificationCount > 0"
                    overlap
                >
                    <v-icon>mdi-bell-outline</v-icon>
                </v-badge>
                <v-tooltip activator="parent" location="bottom"
                    >Notifications</v-tooltip
                >
            </v-btn>

            <!-- User Menu -->
            <v-menu offset="8">
                <template v-slot:activator="{ props }">
                    <v-btn v-bind="props" variant="text" class="px-2">
                        <v-avatar color="primary" size="32" class="mr-2">
                            <span class="text-body-2 font-weight-medium">
                                {{ user?.name?.charAt(0)?.toUpperCase() }}
                            </span>
                        </v-avatar>
                        <span class="d-none d-md-inline text-body-2">{{
                            user?.name
                        }}</span>
                        <v-icon size="small" class="ml-1"
                            >mdi-chevron-down</v-icon
                        >
                    </v-btn>
                </template>
                <v-list density="compact" min-width="200" class="pa-2">
                    <v-list-item class="mb-2 rounded-lg bg-surface-variant">
                        <template v-slot:prepend>
                            <v-avatar color="primary" size="40">
                                <span class="text-body-1 font-weight-medium">
                                    {{ user?.name?.charAt(0)?.toUpperCase() }}
                                </span>
                            </v-avatar>
                        </template>
                        <v-list-item-title class="font-weight-medium">{{
                            user?.name
                        }}</v-list-item-title>
                        <v-list-item-subtitle class="text-caption">{{
                            user?.email
                        }}</v-list-item-subtitle>
                    </v-list-item>
                    <v-divider class="my-2" />
                    <v-list-item
                        @click="router.visit(route('profile.edit'))"
                        prepend-icon="mdi-account-outline"
                        rounded="lg"
                        style="cursor: pointer"
                    >
                        Profile Settings
                    </v-list-item>
                    <v-list-item
                        prepend-icon="mdi-logout"
                        rounded="lg"
                        @click="logout"
                        class="text-error"
                    >
                        Sign Out
                    </v-list-item>
                </v-list>
            </v-menu>
        </v-app-bar>

        <!-- Navigation Drawer -->
        <v-navigation-drawer
            v-model="drawer"
            :rail="rail"
            permanent
            class="border-e"
        >
            <v-list nav class="pa-2">
                <v-list-item
                    v-for="item in navItems"
                    :key="item.route"
                    @click="router.visit(route(item.route))"
                    :prepend-icon="
                        isActive(item.route) ? item.activeIcon : item.icon
                    "
                    :title="item.title"
                    :active="isActive(item.route)"
                    color="primary"
                    rounded="lg"
                    class="mb-1"
                    style="cursor: pointer"
                >
                    <template
                        v-slot:append
                        v-if="
                            item.route === 'incidents.index' &&
                            $page.props.stats?.activeIncidents
                        "
                    >
                        <v-chip
                            color="error"
                            size="x-small"
                            class="font-weight-bold"
                        >
                            {{ $page.props.stats.activeIncidents }}
                        </v-chip>
                    </template>
                </v-list-item>
            </v-list>

            <template v-slot:append>
                <div class="pa-2">
                    <v-divider class="mb-2" />
                    <v-list nav density="compact">
                        <v-list-item
                            :prepend-icon="
                                rail ? 'mdi-chevron-right' : 'mdi-chevron-left'
                            "
                            :title="rail ? 'Expand' : 'Collapse'"
                            @click="rail = !rail"
                            rounded="lg"
                            class="text-medium-emphasis"
                        />
                    </v-list>
                </div>
            </template>
        </v-navigation-drawer>

        <!-- Main Content -->
        <v-main class="bg-background">
            <!-- Page Header -->
            <header v-if="$slots.header" class="bg-surface border-b">
                <v-container fluid class="pa-4 pa-md-6 py-4">
                    <slot name="header" />
                </v-container>
            </header>

            <v-container fluid class="pa-4 pa-md-6">
                <!-- Flash Messages -->
                <v-snackbar
                    :model-value="!!$page.props.flash?.success"
                    color="success"
                    timeout="4000"
                    location="top right"
                    multi-line
                >
                    <div class="d-flex align-center">
                        <v-icon class="mr-2">mdi-check-circle</v-icon>
                        {{ $page.props.flash?.success }}
                    </div>
                </v-snackbar>

                <v-snackbar
                    :model-value="!!$page.props.flash?.error"
                    color="error"
                    timeout="6000"
                    location="top right"
                    multi-line
                >
                    <div class="d-flex align-center">
                        <v-icon class="mr-2">mdi-alert-circle</v-icon>
                        {{ $page.props.flash?.error }}
                    </div>
                </v-snackbar>

                <!-- Global Real-time Alert Snackbar -->
                <v-snackbar
                    v-model="alertSnackbar.show"
                    :color="alertSnackbar.color"
                    :timeout="alertSnackbar.timeout"
                    location="top"
                    multi-line
                    vertical
                >
                    <template v-slot:actions>
                        <v-btn
                            variant="text"
                            @click="alertSnackbar.show = false"
                            icon="mdi-close"
                        />
                    </template>

                    <div class="d-flex align-center mb-2">
                        <v-icon class="mr-2">{{
                            alertSnackbar.severity === "critical"
                                ? "mdi-alert-octagon"
                                : alertSnackbar.severity === "offline"
                                  ? "mdi-power-off"
                                  : "mdi-alert"
                        }}</v-icon>
                        <span class="font-weight-bold">{{
                            alertSnackbar.device
                        }}</span>
                        <v-spacer />
                        <v-chip size="x-small" variant="tonal" class="ml-2">
                            REAL-TIME
                        </v-chip>
                    </div>
                    <div class="text-body-2">{{ alertSnackbar.message }}</div>
                    <v-btn
                        block
                        variant="tonal"
                        size="small"
                        class="mt-3"
                        @click="
                            alertSnackbar.show = false;
                            router.visit(route('incidents.index'));
                        "
                    >
                        View Details
                    </v-btn>
                </v-snackbar>

                <slot />
            </v-container>
        </v-main>
    </v-app>
</template>

<style scoped>
.v-navigation-drawer {
    transition: all 0.2s ease-in-out;
}

.v-list-item--active {
    background: linear-gradient(
        90deg,
        rgba(6, 182, 212, 0.15),
        transparent
    ) !important;
}

.v-list-item--active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 8px;
    bottom: 8px;
    width: 3px;
    background: rgb(var(--v-theme-primary));
    border-radius: 0 4px 4px 0;
}
</style>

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
    // Add transition class for smooth theme switch
    document.documentElement.classList.add("theme-transitioning");
    const newTheme = theme.global.current.value.dark ? "light" : "dark";
    if (typeof theme.change === "function") {
        theme.change(newTheme);
    } else {
        theme.global.name.value = newTheme;
    }
    localStorage.setItem("theme", newTheme);
    // Remove transition class after animation completes
    setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
    }, 500);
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

// Navigation items grouped by section
const mainNavItems = computed(() => [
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
        title: "Incidents",
        icon: "mdi-alert-circle-outline",
        activeIcon: "mdi-alert-circle",
        route: "incidents.index",
    },
]);

const managementNavItems = computed(() => {
    const items = [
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
        <v-app-bar elevation="0" class="app-bar-glass border-b">
            <v-app-bar-nav-icon @click="drawer = !drawer" class="d-lg-none" />

            <v-toolbar-title class="d-flex align-center">
                <div class="d-flex align-center px-2">
                    <v-avatar color="transparent" size="34" class="mr-3">
                        <img
                            src="/img/logo.svg"
                            alt="Logo"
                            height="34"
                            width="34"
                        />
                    </v-avatar>
                    <div>
                        <span class="font-weight-bold text-body-1"
                            >SNMP Monitor</span
                        >
                        <div
                            class="text-caption text-medium-emphasis d-none d-sm-block"
                            style="margin-top: -2px; font-size: 0.65rem"
                        >
                            Network Monitoring
                        </div>
                    </div>
                </div>
            </v-toolbar-title>

            <v-spacer />

            <!-- Current Time -->
            <div
                class="text-body-2 text-medium-emphasis d-none d-md-flex align-center mr-3 font-tabular"
            >
                <v-icon size="14" class="mr-1">mdi-clock-outline</v-icon>
                {{ currentTime }}
            </div>

            <v-divider vertical class="mx-1 d-none d-md-block" length="24" />

            <!-- Sound Toggle -->
            <v-btn
                icon
                variant="text"
                size="small"
                class="mx-1"
                @click="toggleSound"
                :color="soundEnabled ? 'primary' : undefined"
            >
                <v-icon size="20">
                    {{ soundEnabled ? "mdi-volume-high" : "mdi-volume-off" }}
                </v-icon>
                <v-tooltip activator="parent" location="bottom">
                    {{ soundEnabled ? "Mute Sounds" : "Enable Sounds" }}
                </v-tooltip>
            </v-btn>

            <!-- Theme Toggle -->
            <v-btn
                icon
                variant="text"
                size="small"
                @click="toggleTheme"
                class="mx-1 theme-toggle-btn"
            >
                <v-icon size="20">{{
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
                size="small"
                class="mx-1"
                @click="router.visit(route('incidents.index'))"
            >
                <v-badge
                    :color="notificationCount > 0 ? 'error' : 'grey'"
                    :content="notificationCount"
                    :model-value="notificationCount > 0"
                    overlap
                >
                    <v-icon size="20">mdi-bell-outline</v-icon>
                </v-badge>
                <v-tooltip activator="parent" location="bottom"
                    >Notifications</v-tooltip
                >
            </v-btn>

            <v-divider vertical class="mx-1 d-none d-sm-block" length="24" />

            <!-- User Menu -->
            <v-menu offset="8">
                <template v-slot:activator="{ props }">
                    <v-btn v-bind="props" variant="text" class="px-2 ml-1">
                        <v-avatar color="primary" size="30" class="mr-2">
                            <span
                                class="text-caption font-weight-bold"
                                style="font-size: 0.7rem"
                            >
                                {{ user?.name?.charAt(0)?.toUpperCase() }}
                            </span>
                        </v-avatar>
                        <span class="d-none d-md-inline text-body-2">{{
                            user?.name
                        }}</span>
                        <v-icon size="16" class="ml-1">mdi-chevron-down</v-icon>
                    </v-btn>
                </template>
                <v-list density="compact" min-width="220" class="pa-2">
                    <v-list-item class="mb-2 rounded-lg bg-surface-variant">
                        <template v-slot:prepend>
                            <v-avatar color="primary" size="36">
                                <span
                                    class="text-caption font-weight-bold"
                                    style="font-size: 0.75rem"
                                >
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
            <!-- Main Navigation -->
            <v-list nav class="pa-2 pt-3">
                <div v-if="!rail" class="section-label">MAIN</div>
                <v-list-item
                    v-for="item in mainNavItems"
                    :key="item.route"
                    @click="router.visit(route(item.route))"
                    :prepend-icon="
                        isActive(item.route) ? item.activeIcon : item.icon
                    "
                    :title="item.title"
                    :active="isActive(item.route)"
                    color="primary"
                    rounded="lg"
                    class="mb-1 nav-item"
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

                <v-divider class="my-3 mx-2" />

                <div v-if="!rail" class="section-label">MANAGEMENT</div>
                <v-list-item
                    v-for="item in managementNavItems"
                    :key="item.route"
                    @click="router.visit(route(item.route))"
                    :prepend-icon="
                        isActive(item.route) ? item.activeIcon : item.icon
                    "
                    :title="item.title"
                    :active="isActive(item.route)"
                    color="primary"
                    rounded="lg"
                    class="mb-1 nav-item"
                    style="cursor: pointer"
                />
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
.app-bar-glass {
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
}

.v-theme--light .app-bar-glass {
    background: rgba(255, 255, 255, 0.85) !important;
}

.v-theme--dark .app-bar-glass {
    background: rgba(12, 18, 34, 0.85) !important;
}

.v-navigation-drawer {
    transition: all 0.2s ease-in-out;
}

.nav-item {
    transition: all 0.15s ease;
    margin-bottom: 2px;
}

.nav-item:hover:not(.v-list-item--active) {
    background: var(--sidebar-hover);
}

.v-list-item--active {
    background: var(--sidebar-active-bg) !important;
}

.v-list-item--active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 8px;
    bottom: 8px;
    width: 3px;
    background: var(--sidebar-active-accent);
    border-radius: 0 4px 4px 0;
}

.theme-toggle-btn .v-icon {
    transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

.theme-toggle-btn:hover .v-icon {
    transform: rotate(30deg);
}

.section-label {
    font-size: 0.625rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    padding: 8px 16px 4px;
    color: var(--chart-axis-label);
}
</style>

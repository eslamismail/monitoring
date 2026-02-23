<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useTheme } from "vuetify";
import { useAuthStore } from "../stores/auth";
import socket from "../utils/socket";

const auth = useAuthStore();

// Watch for authentication changes
watch(
    () => auth.isAuthenticated,
    (val) => {
        if (val) {
            if (!socket.connected) socket.connect();
        } else {
            socket.disconnect();
        }
    },
);
const router = useRouter();
const route = useRoute();
const theme = useTheme();

const drawer = ref(true);
const rail = ref(false);
const currentTime = ref("");
const soundEnabled = ref(
    localStorage.getItem("sound_notifications") !== "false",
);

const alertSnackbar = ref({
    show: false,
    message: "",
    color: "error",
    timeout: 6000,
    severity: "info",
    device: "",
});

const notificationCount = ref(0);

const toggleTheme = () => {
    document.documentElement.classList.add("theme-transitioning");
    const newTheme = theme.global.current.value.dark ? "light" : "dark";
    theme.global.name.value = newTheme;
    localStorage.setItem("theme", newTheme);
    setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
    }, 500);
};

const toggleSound = () => {
    soundEnabled.value = !soundEnabled.value;
    localStorage.setItem("sound_notifications", soundEnabled.value.toString());
};

const playNotificationSound = () => {
    if (!soundEnabled.value) return;
    try {
        const audio = new Audio(
            "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3",
        );
        audio.volume = 0.5;
        audio.play().catch((e) => console.warn("Audio blocked:", e));
    } catch (error) {
        console.error("Sound failed:", error);
    }
};

onMounted(() => {
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme) theme.global.name.value = savedTheme;

    updateTime();
    setInterval(updateTime, 60000);

    // Socket.io integration
    if (auth.isAuthenticated) {
        socket.connect();
        socket.on("alert.triggered", (e) => {
            showGlobalAlert(e);
        });
        socket.on("metrics.updated", (e) => {
            if (e.status === "offline") showGlobalStatusAlert(e);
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

const mainNavItems = [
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
];

const managementNavItems = computed(() => {
    const items = [
        {
            title: "Alerts",
            icon: "mdi-bell-outline",
            activeIcon: "mdi-bell",
            route: "alerts.index",
        },
    ];
    if (auth.isAdmin) {
        items.push({
            title: "Users",
            icon: "mdi-account-group-outline",
            activeIcon: "mdi-account-group",
            route: "users.index",
        });
    }
    return items;
});

const isActive = (routeName) =>
    route.name === routeName ||
    (route.name && route.name.toString().startsWith(routeName.split(".")[0]));

const logout = () => {
    auth.logout();
    router.push({ name: "login" });
    socket.disconnect();
};
</script>

<template>
    <v-app>
        <v-app-bar elevation="0" class="app-bar-glass border-b">
            <v-app-bar-nav-icon @click="drawer = !drawer" class="d-lg-none" />
            <v-toolbar-title class="d-flex align-center">
                <div class="d-flex align-center px-2">
                    <v-avatar color="transparent" size="34" class="mr-3">
                        <v-icon color="primary">mdi-monitor-cellphone</v-icon>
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

            <div
                class="text-body-2 text-medium-emphasis d-none d-md-flex align-center mr-3 font-tabular"
            >
                <v-icon size="14" class="mr-1">mdi-clock-outline</v-icon>
                {{ currentTime }}
            </div>

            <v-divider vertical class="mx-1 d-none d-md-block" length="24" />

            <v-btn
                icon
                variant="text"
                size="small"
                class="mx-1"
                @click="toggleSound"
                :color="soundEnabled ? 'primary' : undefined"
            >
                <v-icon size="20">{{
                    soundEnabled ? "mdi-volume-high" : "mdi-volume-off"
                }}</v-icon>
                <v-tooltip activator="parent" location="bottom">{{
                    soundEnabled ? "Mute Sounds" : "Enable Sounds"
                }}</v-tooltip>
            </v-btn>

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
                <v-tooltip activator="parent" location="bottom"
                    >Switch Theme</v-tooltip
                >
            </v-btn>

            <v-btn
                icon
                variant="text"
                size="small"
                class="mx-1"
                @click="router.push({ name: 'incidents.index' })"
            >
                <v-badge
                    :color="notificationCount > 0 ? 'error' : 'grey'"
                    :content="notificationCount"
                    :model-value="notificationCount > 0"
                >
                    <v-icon size="20">mdi-bell-outline</v-icon>
                </v-badge>
            </v-btn>

            <v-divider vertical class="mx-1 d-none d-sm-block" length="24" />

            <v-menu offset="8">
                <template v-slot:activator="{ props }">
                    <v-btn v-bind="props" variant="text" class="px-2 ml-1">
                        <v-avatar color="primary" size="30" class="mr-2">
                            <span class="text-caption font-weight-bold">{{
                                auth.user?.name?.charAt(0)?.toUpperCase()
                            }}</span>
                        </v-avatar>
                        <span class="d-none d-md-inline text-body-2">{{
                            auth.user?.name
                        }}</span>
                        <v-icon size="16" class="ml-1">mdi-chevron-down</v-icon>
                    </v-btn>
                </template>
                <v-list density="compact" min-width="220" class="pa-2">
                    <v-list-item class="mb-2 rounded-lg bg-surface-variant">
                        <template v-slot:prepend>
                            <v-avatar color="primary" size="36">
                                <span class="text-caption font-weight-bold">{{
                                    auth.user?.name?.charAt(0)?.toUpperCase()
                                }}</span>
                            </v-avatar>
                        </template>
                        <v-list-item-title class="font-weight-medium">{{
                            auth.user?.name
                        }}</v-list-item-title>
                        <v-list-item-subtitle class="text-caption">{{
                            auth.user?.email
                        }}</v-list-item-subtitle>
                    </v-list-item>
                    <v-divider class="my-2" />
                    <v-list-item
                        @click="router.push({ name: 'profile' })"
                        prepend-icon="mdi-account-outline"
                        rounded="lg"
                        >Profile Settings</v-list-item
                    >
                    <v-list-item
                        prepend-icon="mdi-logout"
                        rounded="lg"
                        @click="logout"
                        class="text-error"
                        >Sign Out</v-list-item
                    >
                </v-list>
            </v-menu>
        </v-app-bar>

        <v-navigation-drawer
            v-model="drawer"
            :rail="rail"
            permanent
            class="border-e"
        >
            <v-list nav class="pa-2 pt-3">
                <div v-if="!rail" class="section-label">MAIN</div>
                <v-list-item
                    v-for="item in mainNavItems"
                    :key="item.route"
                    @click="router.push({ name: item.route })"
                    :prepend-icon="
                        isActive(item.route) ? item.activeIcon : item.icon
                    "
                    :title="item.title"
                    :active="isActive(item.route)"
                    color="primary"
                    rounded="lg"
                    class="mb-1 nav-item"
                />

                <v-divider class="my-3 mx-2" />

                <div v-if="!rail" class="section-label">MANAGEMENT</div>
                <v-list-item
                    v-for="item in managementNavItems"
                    :key="item.route"
                    @click="router.push({ name: item.route })"
                    :prepend-icon="
                        isActive(item.route) ? item.activeIcon : item.icon
                    "
                    :title="item.title"
                    :active="isActive(item.route)"
                    color="primary"
                    rounded="lg"
                    class="mb-1 nav-item"
                />
            </v-list>
            <template v-slot:append>
                <v-divider />
                <v-list-item
                    :prepend-icon="
                        rail ? 'mdi-chevron-right' : 'mdi-chevron-left'
                    "
                    :title="rail ? 'Expand' : 'Collapse'"
                    @click="rail = !rail"
                    class="text-medium-emphasis"
                />
            </template>
        </v-navigation-drawer>

        <v-main class="bg-background">
            <v-container fluid class="pa-4 pa-md-6">
                <v-snackbar
                    v-model="alertSnackbar.show"
                    :color="alertSnackbar.color"
                    :timeout="alertSnackbar.timeout"
                    location="top"
                    multi-line
                >
                    <div class="d-flex align-center mb-2">
                        <v-icon class="mr-2">{{
                            alertSnackbar.severity === "critical"
                                ? "mdi-alert-octagon"
                                : "mdi-alert"
                        }}</v-icon>
                        <span class="font-weight-bold">{{
                            alertSnackbar.device
                        }}</span>
                        <v-spacer />
                        <v-chip size="x-small" variant="tonal" class="ml-2"
                            >REAL-TIME</v-chip
                        >
                    </div>
                    <div class="text-body-2">{{ alertSnackbar.message }}</div>
                    <v-btn
                        block
                        variant="tonal"
                        size="small"
                        class="mt-3"
                        @click="
                            alertSnackbar.show = false;
                            router.push({ name: 'incidents.index' });
                        "
                    >
                        View Details
                    </v-btn>
                </v-snackbar>

                <router-view v-slot="{ Component }">
                    <transition name="fade" mode="out-in">
                        <component :is="Component" />
                    </transition>
                </router-view>
            </v-container>
        </v-main>
    </v-app>
</template>

<style scoped>
.app-bar-glass {
    backdrop-filter: blur(12px);
}
.nav-item {
    transition: all 0.15s ease;
    cursor: pointer;
}
.section-label {
    font-size: 0.625rem;
    font-weight: 700;
    text-transform: uppercase;
    padding: 8px 16px 4px;
    color: grey;
}
.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}
</style>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import moment from "moment";
import { useRouter, useRoute } from "vue-router";
import { useTheme } from "vuetify";
import { useAuthStore } from "@stores/auth";
import { useSettingsStore } from "@stores/settings";
import { useMonitoringStore } from "@stores/monitoring";
import { useSocketStore } from "@stores/socket";
import { useSocket } from "@composables/useSocket";
import socketInstance from "@utils/socket";
import axios from "@utils/axios";
import BrandLogo from "@shared/components/BrandLogo.vue";
import { MAIN_NAV_ITEMS, MANAGEMENT_NAV_ITEMS } from "@constants/navigation";

const auth = useAuthStore();
const settingsStore = useSettingsStore();
const monitoringStore = useMonitoringStore();
const socketStore = useSocketStore();
const { on, connect, disconnect, isConnected } = useSocket();
const socket = socketInstance;

watch(
  () => auth.isAuthenticated,
  (val) => {
    if (val) {
      if (!isConnected.value) connect();
    } else {
      disconnect();
    }
  },
);

const router = useRouter();
const route = useRoute();
const theme = useTheme();

// Clear the badge when the user is on the incidents page
watch(
  () => route.name,
  (name) => {
    if (name && String(name).startsWith("incidents")) {
      monitoringStore.clearOpenIncidentsCount();
    }
  },
  { immediate: true },
);

const drawer = ref(window.innerWidth > 1264);
const rail = ref(false);
const isMobile = computed(() => {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 1264;
});

// Update drawer status on resize
onMounted(() => {
  window.addEventListener("resize", () => {
    if (window.innerWidth >= 1264) {
      drawer.value = true;
    }
  });
});
const currentTime = ref("");
const soundEnabled = ref(true);

const notificationCount = computed(() => monitoringStore.openIncidentsCount);

const toggleTheme = () => {
  document.documentElement.classList.add("theme-transitioning");
  const newTheme = theme.global.current.value.dark ? "light" : "dark";

  // Use the new per-user persistence action
  settingsStore.updateUserSetting("theme", newTheme);

  setTimeout(
    () => document.documentElement.classList.remove("theme-transitioning"),
    500,
  );
};

const toggleSound = () => {
  soundEnabled.value = !soundEnabled.value;
  settingsStore.updateUserSetting("sound_notifications", soundEnabled.value);
};

const notificationAudio = new Audio("/notification.mp3");
notificationAudio.volume = 0.5;

const playNotificationSound = () => {
  if (!soundEnabled.value) return;
  notificationAudio.currentTime = 0;
  notificationAudio.play().catch(() => {});
};

const fetchIncidentsCount = async () => {
  try {
    const res = await axios.get("/incidents/stats");
    // axios interceptor returns unified envelope: { status, data, message, meta }
    // data field holds: { open, acknowledged, resolved_24h, total_active }
    const stats = res?.data ?? res;
    monitoringStore.setOpenIncidentsCount(Number(stats?.open ?? 0));
  } catch {
    // silently ignore — stale count is acceptable
  }
};

// Watch for app name changes to update page title
watch(
  () => settingsStore.appName,
  (name) => {
    if (name) {
      let pageName = route.meta.title as string | undefined;
      if (pageName) {
        pageName = pageName.split(" — ")[0].split(" - ")[0];
      } else {
        const routeName = String(route.name || "");
        const parts = routeName.split(".");
        const base = parts[0];
        const mapping: Record<string, string> = {
          devices: "Devices",
          alerts: "Alerts",
          incidents: "Incidents",
          ai: "AI Insights",
          profile: "Profile",
          settings: "Settings",
          logs: "Logs",
          tools: "Tools",
          landing: "",
        };
        pageName =
          mapping[base] || base.charAt(0).toUpperCase() + base.slice(1);
      }
      document.title =
        pageName && pageName !== "" ? `${name} - ${pageName}` : name;
    }
  },
  { immediate: true },
);

// Watch for user profile changes (especially loading on refresh)
watch(
  () => auth.user,
  async (user) => {
    if (user) {
      await settingsStore.fetchSettings(user.ui_settings);
      soundEnabled.value = settingsStore.soundEnabled;
    }
  },
);

onMounted(async () => {
  // Initial fetch if user already exists
  if (auth.user) {
    await settingsStore.fetchSettings(auth.user?.ui_settings);
    soundEnabled.value = settingsStore.soundEnabled;
  }

  updateTime();
  setInterval(updateTime, 60000);

  socketStore.initializeSocketListeners();

  if (auth.isAuthenticated) {
    connect();
    await fetchIncidentsCount();

    // Re-sync count on socket reconnect (handles offline→online transitions)
    socket.on("connect", fetchIncidentsCount);

    on("alert.triggered", (e: any) => {
      // Optimistically increment — incident.updated will correct it
      monitoringStore.incrementOpenIncidents();
      showGlobalAlert(e);
    });

    on("incident.updated", (event: any) => {
      // Authoritative count from backend always wins
      if (event.stats != null) {
        monitoringStore.setOpenIncidentsCount(event.stats.open ?? 0);
      }
    });

    on("metrics.updated", (e: any) => {
      if (e.status === "offline") showGlobalStatusAlert(e);
    });

    on("system.notification", (e: any) => {
      monitoringStore.showSnackbar(
        e.message,
        e.type || "info",
        e.timeout || 6000,
        e.severity || e.type || "info",
      );
    });
  }
});

const showGlobalAlert = (event: any) => {
  monitoringStore.showSnackbar(
    event.message,
    event.severity === "critical" ? "error" : "warning",
    8000,
    event.severity,
    event.device_name,
    {
      label: "View Details",
      onClick: () => {
        router.push({ name: "incidents.index" });
      },
    },
  );
  playNotificationSound();
};

const showGlobalStatusAlert = (event: any) => {
  monitoringStore.showSnackbar(
    `Device ${event.device_name} is now ${event.status}`,
    "grey-darken-3",
    6000,
    "offline",
    event.device_name,
    {
      label: "Go to Dashboard",
      onClick: () => {
        router.push({ name: "dashboard" });
      },
    },
  );
};

const updateTime = () => {
  currentTime.value = moment().format("hh:mm A");
};

const mainNavItems = MAIN_NAV_ITEMS;

const managementNavItems = computed(() => {
  // Filter items based on user roles
  return MANAGEMENT_NAV_ITEMS.filter((item) => {
    if (!item.role) return true;
    if (item.role === "admin") return auth.isAdmin;
    return true; // Fallback for other roles if needed
  });
});

const isActive = (routeName: any) =>
  route.name === routeName ||
  (route.name && route.name.toString().startsWith(routeName.split(".")[0]));

onUnmounted(() => {
  socket.off("connect", fetchIncidentsCount);
});

const logout = async () => {
  await auth.logout();
  await monitoringStore.clearOpenIncidentsCount();
  router.push({ name: "landing" });
  disconnect();
};

const routerViewKey = computed(() => {
  if (route.meta.feature === "device-details" && route.params.id) {
    return `device-details-${route.params.id}`;
  }
  return route.fullPath;
});
const showSidebar = computed(() => {
  // Only show sidebar if authenticated AND has an active subscription
  // Regular users without a plan should NEVER see the sidebar
  return auth.isAuthenticated && auth.hasActiveSubscription;
});
</script>

<template>
  <v-app :class="{ 'no-sidebar': !showSidebar }">
    <!-- ─── Sidebar ───────────────────────────────────────────────── -->
    <v-navigation-drawer
      v-if="showSidebar"
      v-model="drawer"
      :rail="rail && !isMobile"
      :permanent="!isMobile"
      :temporary="isMobile"
      class="sidebar"
      :width="260"
    >
      <!-- Logo area -->
      <div class="sidebar__logo" :class="{ 'sidebar__logo--collapsed': rail }">
        <div class="sidebar__logo-icon">
          <BrandLogo color="primary" size="20" />
        </div>
        <transition name="fade">
          <span v-if="!rail" class="sidebar__logo-text">{{
            settingsStore.appName
          }}</span>
        </transition>
      </div>

      <div class="sidebar__nav">
        <!-- Main nav -->
        <div v-if="!rail" class="sidebar__section-label">MONITOR</div>
        <nav class="sidebar__list">
          <button
            v-for="item in mainNavItems"
            :key="item.route"
            class="sidebar__item"
            :class="{ 'sidebar__item--active': isActive(item.route) }"
            @click="router.push({ name: item.route })"
          >
            <v-icon size="18" class="sidebar__item-icon">
              {{ isActive(item.route) ? item.activeIcon : item.icon }}
            </v-icon>
            <transition name="fade">
              <span v-if="!rail" class="sidebar__item-label">{{
                item.title
              }}</span>
            </transition>
            <span
              v-if="
                item.route === 'incidents.index' &&
                notificationCount > 0 &&
                !rail
              "
              class="sidebar__badge"
            >
              {{ notificationCount }}
            </span>
          </button>
        </nav>

        <div class="sidebar__divider" />

        <!-- Management nav -->
        <div v-if="!rail" class="sidebar__section-label">MANAGE</div>
        <nav class="sidebar__list">
          <button
            v-for="item in managementNavItems"
            :key="item.route"
            class="sidebar__item"
            :class="{ 'sidebar__item--active': isActive(item.route) }"
            @click="router.push({ name: item.route })"
          >
            <v-icon size="18" class="sidebar__item-icon">
              {{ isActive(item.route) ? item.activeIcon : item.icon }}
            </v-icon>
            <transition name="fade">
              <span v-if="!rail" class="sidebar__item-label">{{
                item.title
              }}</span>
            </transition>
          </button>
        </nav>
      </div>

      <!-- Collapse toggle -->
      <template v-slot:append>
        <div class="sidebar__footer">
          <button class="sidebar__collapse-btn" @click="rail = !rail">
            <v-icon size="16">{{
              rail ? "mdi-chevron-right" : "mdi-chevron-left"
            }}</v-icon>
            <transition name="fade">
              <span v-if="!rail" class="sidebar__collapse-label">Collapse</span>
            </transition>
          </button>
          <transition name="fade">
            <div v-if="!rail" class="sidebar__copyright">
              © 2026 Eslam Ismail. All Rights Reserved.
            </div>
          </transition>
        </div>
      </template>
    </v-navigation-drawer>

    <!-- ─── Top Bar ────────────────────────────────────────────────── -->
    <v-app-bar elevation="0" class="topbar" height="58">
      <v-app-bar-nav-icon
        v-if="showSidebar"
        @click.stop="drawer = !drawer"
        class="d-lg-none ml-2"
        size="small"
      />

      <v-toolbar-title class="topbar__brand d-none">
        <!-- Logo moved exclusively to sidebar -->
      </v-toolbar-title>

      <v-spacer />

      <!-- Clock -->
      <div class="topbar__clock d-none d-md-flex">
        <v-icon size="13" class="mr-1">mdi-clock-outline</v-icon>
        {{ currentTime }}
      </div>

      <div class="topbar__divider d-none d-md-block" />

      <!-- Sound -->
      <v-btn
        icon
        variant="text"
        size="small"
        class="topbar__icon-btn"
        @click="toggleSound"
      >
        <v-icon size="18" :color="soundEnabled ? 'primary' : ''">
          {{ soundEnabled ? "mdi-volume-high" : "mdi-volume-off" }}
        </v-icon>
        <v-tooltip activator="parent" location="bottom">{{
          soundEnabled ? "Mute" : "Unmute"
        }}</v-tooltip>
      </v-btn>

      <!-- Theme -->
      <v-btn
        icon
        variant="text"
        size="small"
        class="topbar__icon-btn"
        @click="toggleTheme"
      >
        <v-icon size="18">{{
          theme.global.current.value.dark
            ? "mdi-weather-sunny"
            : "mdi-weather-night"
        }}</v-icon>
        <v-tooltip activator="parent" location="bottom">Toggle theme</v-tooltip>
      </v-btn>

      <!-- Notifications -->
      <v-btn
        icon
        variant="text"
        size="small"
        class="topbar__icon-btn"
        @click="router.push({ name: 'incidents.index' })"
      >
        <v-badge
          :color="notificationCount > 0 ? 'error' : 'grey'"
          :content="notificationCount"
          :model-value="notificationCount > 0"
        >
          <v-icon size="18">mdi-bell-outline</v-icon>
        </v-badge>
      </v-btn>

      <div class="topbar__divider d-none d-sm-block" />

      <!-- User Menu -->
      <v-menu offset="10">
        <template v-slot:activator="{ props }">
          <v-btn v-bind="props" variant="text" class="topbar__user-btn px-2">
            <div class="topbar__avatar">
              <img
                v-if="auth.user?.avatar_url"
                :src="auth.user.avatar_url"
                :alt="auth.user.name"
              />
              <template v-else>
                {{ auth.user?.name?.charAt(0)?.toUpperCase() }}
              </template>
            </div>
            <span class="d-none d-md-inline topbar__username">{{
              auth.user?.name
            }}</span>
            <v-icon size="14" class="ml-1" color="medium-emphasis"
              >mdi-chevron-down</v-icon
            >
          </v-btn>
        </template>
        <div class="user-menu">
          <div class="user-menu__profile">
            <div class="user-menu__avatar">
              <img
                v-if="auth.user?.avatar_url"
                :src="auth.user.avatar_url"
                :alt="auth.user.name"
              />
              <template v-else>
                {{ auth.user?.name?.charAt(0)?.toUpperCase() }}
              </template>
            </div>
            <div class="user-menu__info">
              <div class="user-menu__name">{{ auth.user?.name }}</div>
              <div class="user-menu__email">{{ auth.user?.email }}</div>
            </div>
          </div>
          <div class="user-menu__divider" />
          <button
            class="user-menu__item"
            @click="router.push({ name: 'profile' })"
          >
            <v-icon size="16">mdi-account-circle-outline</v-icon>
            Profile Settings
          </button>
          <button
            class="user-menu__item user-menu__item--danger"
            @click="logout"
          >
            <v-icon size="16">mdi-logout</v-icon>
            Sign Out
          </button>
        </div>
      </v-menu>
    </v-app-bar>

    <!-- ─── Main Content ───────────────────────────────────────────── -->
    <v-main class="main-content">
      <div class="main-content__inner">
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in">
            <component :is="Component" :key="routerViewKey" />
          </transition>
        </router-view>
      </div>
    </v-main>
  </v-app>
</template>

<style scoped>
/* ── Top Bar ─────────────────────────────────────── */
.topbar {
  background: rgb(var(--v-theme-surface)) !important;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06) !important;
}

.topbar__brand {
  display: flex;
  align-items: center;
  font-size: 0.95rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.topbar__brand-name {
  font-weight: 700;
  font-size: 0.95rem;
  letter-spacing: -0.01em;
}

.topbar__clock {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.35);
  align-items: center;
  font-variant-numeric: tabular-nums;
  margin-right: 4px;
}

.topbar__divider {
  width: 1px;
  height: 20px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  margin: 0 6px;
}

.topbar__icon-btn {
  opacity: 0.7;
  transition: opacity 0.15s;
}

.topbar__icon-btn:hover {
  opacity: 1;
}

.topbar__user-btn {
  height: 36px !important;
  border-radius: 10px !important;
  gap: 8px;
}

.topbar__avatar {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.2);
  color: rgb(var(--v-theme-primary));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  font-weight: 800;
  overflow: hidden;
}

.topbar__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.topbar__username {
  font-size: 0.875rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.8);
}

/* ── User Menu ───────────────────────────────────── */
.user-menu {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 16px;
  padding: 8px;
  min-width: 220px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25);
}

.user-menu__profile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 12px;
}

.user-menu__avatar {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.2);
  color: rgb(var(--v-theme-primary));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.875rem;
  font-weight: 800;
  flex-shrink: 0;
  overflow: hidden;
}

.user-menu__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-menu__name {
  font-size: 0.875rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.user-menu__email {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}

.user-menu__divider {
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  margin: 4px 0;
}

.user-menu__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 10px;
  font-size: 0.875rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.7);
  transition:
    background 0.15s,
    color 0.15s;
  text-align: left;
}

.user-menu__item:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.95);
}

.user-menu__item--danger {
  color: rgb(var(--v-theme-error));
}
.user-menu__item--danger:hover {
  background: rgba(var(--v-theme-error), 0.08);
  color: rgb(var(--v-theme-error));
}

/* ── Sidebar ─────────────────────────────────────── */
.sidebar {
  background: rgb(var(--v-theme-surface)) !important;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.06) !important;
  padding: 0 !important;
}

.sidebar__logo {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 16px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.05);
  margin-bottom: 8px;
}

.sidebar__logo--collapsed {
  justify-content: center;
  padding: 16px 0 12px;
}

.sidebar__logo-icon {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sidebar__logo-text {
  font-size: 0.875rem;
  font-weight: 800;
  color: rgba(var(--v-theme-on-surface), 0.9);
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.sidebar__nav {
  padding: 4px 8px;
  flex: 1;
}

.sidebar__section-label {
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: rgba(var(--v-theme-on-surface), 0.25);
  padding: 10px 10px 4px;
  text-transform: uppercase;
}

.sidebar__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 10px;
  font-size: 0.875rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.5);
  transition: all 0.15s ease;
  position: relative;
  text-align: left;
}

.sidebar__item:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.sidebar__item--active {
  background: rgba(var(--v-theme-primary), 0.12) !important;
  color: rgb(var(--v-theme-primary)) !important;
  font-weight: 700 !important;
}

.sidebar__item--active .sidebar__item-icon {
  color: rgb(var(--v-theme-primary)) !important;
}

.sidebar__item-icon {
  flex-shrink: 0;
  color: inherit;
}

.sidebar__item-label {
  white-space: nowrap;
  flex: 1;
}

.sidebar__badge {
  font-size: 0.65rem;
  font-weight: 800;
  background: rgb(var(--v-theme-error));
  color: #fff;
  padding: 1px 6px;
  border-radius: 100px;
  min-width: 18px;
  text-align: center;
  margin-left: auto;
}

.sidebar__divider {
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  margin: 8px 4px;
}

.sidebar__footer {
  padding: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.sidebar__collapse-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 10px;
  font-size: 0.8rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.3);
  transition: all 0.15s ease;
}

.sidebar__collapse-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.sidebar__collapse-label {
  white-space: nowrap;
}

.sidebar__copyright {
  font-size: 0.65rem;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.2);
  padding: 8px 10px 4px;
  line-height: 1.2;
  transition: all 0.3s ease;
}

.sidebar:hover .sidebar__copyright {
  color: rgba(var(--v-theme-on-surface), 0.4);
}

/* ── Main ────────────────────────────────────────── */
.main-content {
  background: rgb(var(--v-theme-background)) !important;
  height: calc(100vh - 58px); /* Topbar height is 58px */
  overflow-y: auto;
  scroll-behavior: smooth;
}

.main-content__inner {
  padding: 28px;
  max-width: 1600px;
  min-height: 100%;
}

/* ── Snackbar ─────────────────────────────────────── */
.snackbar-inner {
  display: flex;
  flex-direction: column;
}

.snackbar-inner__header {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
}

.snackbar-inner__device {
  font-weight: 700;
  font-size: 0.875rem;
}

.snackbar-inner__msg {
  font-size: 0.825rem;
  opacity: 0.85;
}

/* ── Animations ──────────────────────────────────── */
.no-sidebar {
  --v-layout-left: 0px !important;
  --v-layout-right: 0px !important;
}

.no-sidebar .topbar {
  padding: 0 48px;
  left: 0 !important;
  width: 100% !important;
}

.no-sidebar .main-content {
  background: #f8fafc;
  padding-left: 0 !important;
}

.no-sidebar .main-content__inner {
  max-width: 100% !important;
  padding: 0 !important;
}

.page-enter-active,
.page-leave-active {
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.page-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.page-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.15s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

import { createRouter, createWebHistory, createWebHashHistory, RouteRecordRaw } from "vue-router";
import { useAuthStore } from "@stores/auth";

const routes: Array<RouteRecordRaw> = [
  {
    path: "/",
    name: "landing",
    component: () => import("@features/landing/Landing.vue"),
    meta: {
      guest: true,
      title: "AI-Powered Infrastructure Monitoring",
    },
  },
  {
    path: "/dashboard",
    name: "dashboard",
    component: () => import("@features/dashboard/Dashboard.vue"),
    meta: { requiresAuth: true, title: "Dashboard" },
  },
  {
    path: "/devices",
    name: "devices.index",
    component: () => import("@features/devices/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/create",
    name: "devices.create",
    component: () => import("@features/devices/Create.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/test",
    name: "test",
    component: () => import("@features/devices/Test.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/:id/edit",
    name: "devices.edit",
    component: () => import("@features/devices/Edit.vue"),
    meta: { requiresAuth: true },
  },

  {
    path: "/devices/:id",
    name: "devices.show",
    component: () => import("@features/devices/Show.vue"),
    redirect: (to: any) => ({
      name: "devices.show.overview",
      params: { id: to.params.id },
    }),
    meta: { requiresAuth: true, feature: "device-details" },
    children: [
      {
        path: "",
        name: "devices.show.overview",
        component: () => import("@features/devices/tabs/Overview.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "network",
        name: "devices.show.network",
        component: () => import("@features/devices/tabs/Network.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "connections",
        name: "devices.show.connections",
        component: () => import("@features/devices/tabs/ActiveConnections.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "processes",
        name: "devices.show.processes",
        component: () => import("@features/devices/tabs/Processes.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "ai-history",
        name: "devices.show.ai-history",
        component: () => import("@features/devices/tabs/AiHistory.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "history",
        name: "devices.show.history",
        component: () => import("@features/devices/tabs/History.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "docker",
        name: "devices.show.docker",
        component: () => import("@features/devices/tabs/Docker.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "database",
        name: "devices.show.database",
        component: () => import("@features/devices/tabs/Database.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "webservers",
        name: "devices.show.webservers",
        component: () => import("@features/devices/tabs/Webservers.vue"),
        meta: { feature: "device-details" },
      },
      {
        path: "logs",
        name: "devices.show.logs",
        component: () => import("@features/devices/tabs/Logs.vue"),
        meta: { feature: "device-details" },
      },
    ],
  },
  {
    path: "/ai-insights",
    name: "ai.insights",
    component: () => import("@features/ai/AiInsights.vue"),
    meta: { requiresAuth: true },
  },

  {
    path: "/alerts",
    name: "alerts.index",
    component: () => import("@features/alerts/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/alerts",
    name: "alerts.index",
    component: () => import("@features/alerts/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/incidents",
    name: "incidents.index",
    component: () => import("@features/incidents/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/incidents/:id",
    name: "incidents.show",
    component: () => import("@features/incidents/Show.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/incidents/:id/forensic",
    name: "incidents.forensic",
    component: () => import("@features/incidents/Forensic.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/agent-guide",
    name: "agent.guide",
    component: () => import("@features/agent/Guide.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/ip-lookup",
    name: "tools.ip-lookup",
    component: () => import("@features/ip-lookup/IpLookup.vue"),
    meta: { requiresAuth: true, title: "IP Lookup — MonitorApp" },
  },
  {
    path: "/speed-test",
    name: "tools.speedtest",
    component: () => import("@features/speed-test/SpeedTest.vue"),
    meta: { requiresAuth: true, title: "Speed Test — MonitorApp" },
  },
  {
    path: "/login",
    name: "login",
    component: () => import("@features/auth/Login.vue"),
    meta: { guest: true, title: "Sign In — MonitorApp" },
  },
  {
    path: "/register",
    name: "register",
    component: () => import("@features/auth/Register.vue"),
    meta: { guest: true, title: "Create Account — MonitorApp" },
  },
  {
    path: "/auth/google/callback",
    name: "auth.google.callback",
    component: () => import("@features/auth/GoogleCallback.vue"),
    meta: { guest: true },
  },
  {
    path: "/profile",
    name: "profile",
    component: () => import("@features/profile/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/users",
    name: "users.index",
    component: () => import("@features/users/Index.vue"),
    meta: { requiresAuth: true, adminOnly: true },
  },
  {
    path: "/settings",
    name: "settings",
    component: () => import("@features/settings/Index.vue"),
    meta: { requiresAuth: true, adminOnly: true },
  },
  {
    path: "/plans",
    name: "plans",
    component: () => import("@features/settings/Plans.vue"),
    meta: { requiresAuth: true, title: "Subscription Plans — MonitorApp" },
  },
  {
    path: "/tickets",
    name: "tickets",
    component: () => import("@features/tickets/Index.vue"),
    meta: { requiresAuth: true, title: "Support Tickets — MonitorApp" },
  },

  {
    path: "/manual",
    name: "manual",
    component: () => import("@features/manual/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/logs",
    name: "logs.viewer",
    component: () => import("@features/logs/LogViewer.vue"),
    meta: { requiresAuth: true, adminOnly: true },
  },
  {
    path: "/:pathMatch(.*)*",
    name: "not-found",
    component: () => import("@features/errors/NotFound.vue"),
    meta: { requiresAuth: false },
  },
];

const isElectron = typeof window !== "undefined" &&
  (window.location.protocol === "file:" || window.navigator.userAgent.toLowerCase().includes("electron"));

const router = createRouter({
  history: isElectron ? createWebHashHistory() : createWebHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  const token = authStore.token;

  // 1. Handle Guest vs Auth
  if (to.meta.requiresAuth && !token) {
    return { name: "login" };
  }

  // 2. Load user data if we have a token but no user state
  if (token && !authStore.user) {
    await authStore.fetchUser();
  }

  // 3. Subscription & Guest Redirection
  // If user is logged in...
  if (token) {
    const isRegularUser = !authStore.isAdmin;
    const noSubscription = !authStore.hasActiveSubscription;

    // A) If trying to access Guest pages (Login/Register/Landing), redirect to App Home
    if (to.meta.guest) {
      return noSubscription && isRegularUser
        ? { name: "plans" }
        : { name: "dashboard" };
    }

    // B) If trying to access protected pages without a plan
    if (
      to.meta.requiresAuth &&
      isRegularUser &&
      noSubscription &&
      to.name !== "plans"
    ) {
      return { name: "plans" };
    }
  }

  // 4. Admin Guard
  if (to.meta.adminOnly && !authStore.isAdmin) {
    return { name: "dashboard" };
  }

  return true;
});

import { useSettingsStore } from "@stores/settings";

router.afterEach((to) => {
  const settingsStore = useSettingsStore();
  const appName = settingsStore.appName;

  let pageName = to.meta.title as string | undefined;
  if (pageName) {
    pageName = pageName.split(" — ")[0].split(" - ")[0];
  } else {
    const name = String(to.name || "");
    const parts = name.split(".");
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

    pageName = mapping[base] || base.charAt(0).toUpperCase() + base.slice(1);
  }

  document.title =
    pageName && pageName !== "" ? `${appName} - ${pageName}` : appName;
});

router.onError((error) => {
  const message = error.message.toLowerCase();
  if (
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("importing a dynamically imported module failed")
  ) {
    window.location.reload();
  }
});

export default router;

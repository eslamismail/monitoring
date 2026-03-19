import { createRouter, createWebHistory, RouteRecordRaw } from "vue-router";

const routes: Array<RouteRecordRaw> = [
  {
    path: "/",
    name: "dashboard",
    component: () => import("@features/Dashboard.vue"),
    meta: { requiresAuth: true },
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
    path: "/devices/:id/edit",
    name: "devices.edit",
    component: () => import("@features/devices/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/:id/metrics-history",
    name: "devices.metricsHistory",
    component: () => import("@features/devices/MetricsHistory.vue"),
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
    path: "/alerts/:id/edit",
    name: "alerts.edit",
    component: () => import("@features/alerts/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/alerts/create",
    name: "alerts.create",
    component: () => import("@features/alerts/Create.vue"),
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
    path: "/login",
    name: "login",
    component: () => import("@features/auth/Login.vue"),
    meta: { guest: true },
  },
  {
    path: "/register",
    name: "register",
    component: () => import("@features/auth/Register.vue"),
    meta: { guest: true },
  },
  {
    path: "/profile",
    name: "profile",
    component: () => import("@features/profile/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/settings",
    name: "settings",
    component: () => import("@features/settings/Index.vue"),
    meta: { requiresAuth: true },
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
    meta: { requiresAuth: true },
  },
  {
    path: "/:pathMatch(.*)*",
    name: "not-found",
    component: () => import("@features/errors/NotFound.vue"),
    meta: { requiresAuth: false },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  const token = localStorage.getItem("token");
  if (to.meta.requiresAuth && !token) {
    return { name: "login" };
  } else if (to.meta.guest && token) {
    return { name: "dashboard" };
  }
  return true;
});

export default router;

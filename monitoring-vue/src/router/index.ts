import { createRouter, createWebHistory, RouteRecordRaw } from "vue-router";

const routes: Array<RouteRecordRaw> = [
  {
    path: "/",
    name: "dashboard",
    component: () => import("../views/Dashboard.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices",
    name: "devices.index",
    component: () => import("../views/devices/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/create",
    name: "devices.create",
    component: () => import("../views/devices/Create.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/:id/edit",
    name: "devices.edit",
    component: () => import("../views/devices/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/devices/:id",
    name: "devices.show",
    component: () => import("../views/devices/Show.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/alerts",
    name: "alerts.index",
    component: () => import("../views/alerts/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/alerts/:id/edit",
    name: "alerts.edit",
    component: () => import("../views/alerts/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/alerts/create",
    name: "alerts.create",
    component: () => import("../views/alerts/Create.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/incidents",
    name: "incidents.index",
    component: () => import("../views/incidents/Index.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/incidents/:id",
    name: "incidents.show",
    component: () => import("../views/incidents/Show.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/login",
    name: "login",
    component: () => import("../views/auth/Login.vue"),
    meta: { guest: true },
  },
  {
    path: "/register",
    name: "register",
    component: () => import("../views/auth/Register.vue"),
    meta: { guest: true },
  },
  {
    path: "/profile",
    name: "profile",
    component: () => import("../views/profile/Edit.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/settings",
    name: "settings",
    component: () => import("../views/settings/Index.vue"),
    meta: { requiresAuth: true },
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

export interface NavItem {
  title: string;
  icon: string;
  activeIcon: string;
  route: string;
  role?: string;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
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
  {
    title: "AI Insights",
    icon: "mdi-brain",
    activeIcon: "mdi-brain",
    route: "ai.insights",
  },
];

export const MANAGEMENT_NAV_ITEMS: NavItem[] = [
  {
    title: "Alerts",
    icon: "mdi-bell-outline",
    activeIcon: "mdi-bell",
    route: "alerts.index",
  },
  {
    title: "IP Lookup",
    icon: "mdi-ip-network-outline",
    activeIcon: "mdi-ip-network",
    route: "tools.ip-lookup",
  },
  {
    title: "Speed Test",
    icon: "mdi-speedometer",
    activeIcon: "mdi-speedometer",
    route: "tools.speedtest",
  },
  {
    title: "Agent Guide",
    icon: "mdi-download-network-outline",
    activeIcon: "mdi-download-network",
    route: "agent.guide",
  },
  {
    title: "User Manual",
    icon: "mdi-book-open-outline",
    activeIcon: "mdi-book-open",
    route: "manual",
  },
  {
    title: "Plans & Billing",
    icon: "mdi-credit-card-outline",
    activeIcon: "mdi-credit-card",
    route: "plans",
  },
  {
    title: "Support Tickets",
    icon: "mdi-chat-question-outline",
    activeIcon: "mdi-chat-question",
    route: "tickets",
  },

  {
    title: "Users",
    icon: "mdi-account-group-outline",
    activeIcon: "mdi-account-group",
    route: "users.index",
    role: "admin",
  },
  {
    title: "System Logs",
    icon: "mdi-text-box-search-outline",
    activeIcon: "mdi-text-box-search",
    route: "logs.viewer",
    role: "admin",
  },
  {
    title: "Settings",
    icon: "mdi-cog-outline",
    activeIcon: "mdi-cog",
    route: "settings",
    role: "admin",
  },
];

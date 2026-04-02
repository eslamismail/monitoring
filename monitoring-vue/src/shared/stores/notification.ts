import { defineStore } from "pinia";

export type NotificationType = "success" | "error" | "warning" | "info";

export interface NotificationItem {
  id: number;
  message: string;
  type: NotificationType;
  duration: number;
  device?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

let _id = 0;

export const useNotificationStore = defineStore("notification", {
  state: () => ({
    items: [] as NotificationItem[],
  }),
  actions: {
    show(
      message: string,
      type: NotificationType = "info",
      duration = 4000,
      device?: string,
      action?: { label: string; onClick: () => void },
    ) {
      if (!message) return;
      this.items.push({ id: ++_id, message, type, duration, device, action });
      if (this.items.length > 5) this.items.shift();
    },
    success(message: string, duration = 4000) {
      this.show(message, "success", duration);
    },
    error(message: string, duration = 6000) {
      this.show(message, "error", duration);
    },
    warning(message: string, duration = 5000) {
      this.show(message, "warning", duration);
    },
    info(message: string, duration = 4000) {
      this.show(message, "info", duration);
    },
    dismiss(id: number) {
      this.items = this.items.filter((i) => i.id !== id);
    },
  },
});

import type { App } from "vue";
import { useNotificationStore } from "@stores/notification";

declare module "vue" {
  interface ComponentCustomProperties {
    $notify: {
      success(message: string, duration?: number): void;
      error(message: string, duration?: number): void;
      warning(message: string, duration?: number): void;
      info(message: string, duration?: number): void;
    };
  }
}

export const notificationPlugin = {
  install(app: App) {
    app.config.globalProperties.$notify = {
      success: (msg: string, duration?: number) =>
        useNotificationStore().success(msg, duration),
      error: (msg: string, duration?: number) =>
        useNotificationStore().error(msg, duration),
      warning: (msg: string, duration?: number) =>
        useNotificationStore().warning(msg, duration),
      info: (msg: string, duration?: number) =>
        useNotificationStore().info(msg, duration),
    };
  },
};

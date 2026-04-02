<script setup lang="ts">
import { watch, onUnmounted } from "vue";
import {
  useNotificationStore,
  type NotificationType,
} from "@stores/notification";

const store = useNotificationStore();

const timers = new Map<number, ReturnType<typeof setTimeout>>();

const iconMap: Record<NotificationType, string> = {
  success: "mdi-check-circle",
  error: "mdi-close-circle",
  warning: "mdi-alert",
  info: "mdi-information",
};

watch(
  () => store.items.map((i) => i.id),
  (ids) => {
    ids.forEach((id) => {
      if (!timers.has(id)) {
        const item = store.items.find((i) => i.id === id);
        if (!item) return;
        const timer = setTimeout(() => {
          store.dismiss(id);
          timers.delete(id);
        }, item.duration);
        timers.set(id, timer);
      }
    });
    // Clear timers for dismissed items
    timers.forEach((_, id) => {
      if (!ids.includes(id)) {
        clearTimeout(timers.get(id));
        timers.delete(id);
      }
    });
  },
  { immediate: true },
);

onUnmounted(() => {
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
});
</script>

<template>
  <teleport to="body">
    <div class="app-notify-container" aria-live="polite" aria-atomic="false">
      <transition-group name="notify" tag="div" class="app-notify-list">
        <div
          v-for="item in store.items"
          :key="item.id"
          class="app-notify-item"
          :class="`app-notify-item--${item.type}`"
        >
          <div class="app-notify-item__main">
            <div class="app-notify-item__icon">
              <v-icon size="20" :color="item.type">{{
                iconMap[item.type]
              }}</v-icon>
            </div>
            <div class="app-notify-item__content">
              <div v-if="item.device" class="app-notify-item__device">
                <v-icon size="12" class="mr-1">mdi-nas</v-icon>
                {{ item.device }}
                <v-chip
                  size="x-small"
                  variant="tonal"
                  class="ml-auto"
                  color="primary"
                  >LIVE</v-chip
                >
              </div>
              <p class="app-notify-item__message">{{ item.message }}</p>

              <v-btn
                v-if="item.action"
                block
                variant="tonal"
                size="x-small"
                rounded="lg"
                class="mt-2 text-none"
                @click="
                  item.action.onClick();
                  store.dismiss(item.id);
                "
              >
                {{ item.action.label }}
              </v-btn>
            </div>
            <button
              class="app-notify-item__close"
              @click="store.dismiss(item.id)"
              aria-label="Dismiss"
            >
              <v-icon size="14">mdi-close</v-icon>
            </button>
          </div>
          <div class="app-notify-item__progress">
            <div
              class="app-notify-item__progress-bar"
              :style="`animation-duration: ${item.duration}ms`"
            />
          </div>
        </div>
      </transition-group>
    </div>
  </teleport>
</template>

<style scoped>
.app-notify-container {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 10000;
  width: 320px;
  max-width: calc(100vw - 32px);
  pointer-events: none;
}

.app-notify-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.app-notify-item {
  position: relative;
  border-radius: 16px;
  overflow: hidden;
  pointer-events: all;
  backdrop-filter: blur(12px);
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.15),
    0 1px 2px rgba(0, 0, 0, 0.1);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgba(var(--v-theme-surface), 0.85);
  transition: all 0.3s ease;
}

.app-notify-item--success {
  border-left: 4px solid rgb(var(--v-theme-success));
}
.app-notify-item--error {
  border-left: 4px solid rgb(var(--v-theme-error));
}
.app-notify-item--warning {
  border-left: 4px solid rgb(var(--v-theme-warning));
}
.app-notify-item--info {
  border-left: 4px solid rgb(var(--v-theme-info));
}

.app-notify-item__main {
  display: flex;
  padding: 14px;
  gap: 12px;
}

.app-notify-item__icon {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border-radius: 10px;
}

.app-notify-item__content {
  flex: 1;
  min-width: 0;
}

.app-notify-item__device {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-bottom: 4px;
  display: flex;
  align-items: center;
}

.app-notify-item__message {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
  color: rgba(var(--v-theme-on-surface), 0.9);
  word-break: break-word;
}

.app-notify-item__close {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: transparent;
  border: none;
  cursor: pointer;
  opacity: 0.3;
  transition: all 0.2s;
  color: rgba(var(--v-theme-on-surface), 1);
}

.app-notify-item__close:hover {
  opacity: 1;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

/* Progress bar */
.app-notify-item__progress {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.app-notify-item__progress-bar {
  height: 100%;
  animation: notify-progress linear forwards;
}

.app-notify-item--success .app-notify-item__progress-bar {
  background: rgb(var(--v-theme-success));
}
.app-notify-item--error .app-notify-item__progress-bar {
  background: rgb(var(--v-theme-error));
}
.app-notify-item--warning .app-notify-item__progress-bar {
  background: rgb(var(--v-theme-warning));
}
.app-notify-item--info .app-notify-item__progress-bar {
  background: rgb(var(--v-theme-info));
}

@keyframes notify-progress {
  from {
    width: 100%;
  }
  to {
    width: 0%;
  }
}

/* Transition */
.notify-enter-active,
.notify-leave-active {
  transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
.notify-enter-from {
  opacity: 0;
  transform: translateX(40px) scale(0.95);
}
.notify-leave-to {
  opacity: 0;
  transform: scale(0.9);
}
.notify-move {
  transition: transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
</style>

<script setup lang="ts">
import { watch, onUnmounted } from 'vue'
import { useNotificationStore, type NotificationType } from '@stores/notification'

const store = useNotificationStore()

const timers = new Map<number, ReturnType<typeof setTimeout>>()

const iconMap: Record<NotificationType, string> = {
  success: 'mdi-check-circle',
  error: 'mdi-close-circle',
  warning: 'mdi-alert',
  info: 'mdi-information',
}

watch(
  () => store.items.map((i) => i.id),
  (ids) => {
    ids.forEach((id) => {
      if (!timers.has(id)) {
        const item = store.items.find((i) => i.id === id)
        if (!item) return
        const timer = setTimeout(() => {
          store.dismiss(id)
          timers.delete(id)
        }, item.duration)
        timers.set(id, timer)
      }
    })
    // Clear timers for dismissed items
    timers.forEach((_, id) => {
      if (!ids.includes(id)) {
        clearTimeout(timers.get(id))
        timers.delete(id)
      }
    })
  },
  { immediate: true }
)

onUnmounted(() => {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
})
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
          <div class="app-notify-item__icon">
            <v-icon size="18" :color="item.type">{{ iconMap[item.type] }}</v-icon>
          </div>
          <p class="app-notify-item__message">{{ item.message }}</p>
          <button
            class="app-notify-item__close"
            @click="store.dismiss(item.id)"
            aria-label="Dismiss"
          >
            <v-icon size="14">mdi-close</v-icon>
          </button>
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
  top: 72px;
  right: 16px;
  z-index: 10000;
  width: 360px;
  max-width: calc(100vw - 32px);
  pointer-events: none;
}

.app-notify-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-notify-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px 16px;
  border-radius: 10px;
  overflow: hidden;
  pointer-events: all;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.2), 0 1px 4px rgba(0, 0, 0, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgb(var(--v-theme-surface));
}

.app-notify-item--success { border-left: 3px solid rgb(var(--v-theme-success)); }
.app-notify-item--error   { border-left: 3px solid rgb(var(--v-theme-error));   }
.app-notify-item--warning { border-left: 3px solid rgb(var(--v-theme-warning)); }
.app-notify-item--info    { border-left: 3px solid rgb(var(--v-theme-info));    }

.app-notify-item__icon {
  flex-shrink: 0;
  margin-top: 1px;
}

.app-notify-item__message {
  flex: 1;
  margin: 0;
  font-size: 0.8375rem;
  font-weight: 500;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.9);
  word-break: break-word;
}

.app-notify-item__close {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: transparent;
  border: none;
  cursor: pointer;
  opacity: 0.45;
  transition: opacity 0.15s;
  color: rgba(var(--v-theme-on-surface), 1);
  margin-top: 1px;
}

.app-notify-item__close:hover {
  opacity: 1;
}

/* Progress bar */
.app-notify-item__progress {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.app-notify-item__progress-bar {
  height: 100%;
  animation: notify-progress linear forwards;
}

.app-notify-item--success .app-notify-item__progress-bar { background: rgb(var(--v-theme-success)); }
.app-notify-item--error   .app-notify-item__progress-bar { background: rgb(var(--v-theme-error));   }
.app-notify-item--warning .app-notify-item__progress-bar { background: rgb(var(--v-theme-warning)); }
.app-notify-item--info    .app-notify-item__progress-bar { background: rgb(var(--v-theme-info));    }

@keyframes notify-progress {
  from { width: 100%; }
  to   { width: 0%;   }
}

/* Transition */
.notify-enter-active,
.notify-leave-active {
  transition: all 0.28s cubic-bezier(0.4, 0, 0.2, 1);
}
.notify-enter-from,
.notify-leave-to {
  opacity: 0;
  transform: translateX(calc(100% + 16px));
}
.notify-move {
  transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
}
</style>

<script setup lang="ts">
interface Props {
  icon?: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
}

withDefaults(defineProps<Props>(), {
  icon: "mdi-package-variant-closed",
  iconColor: "primary",
  subtitle: "",
});

defineSlots<{ action(props: {}): any }>();
</script>

<template>
  <div class="empty-state">
    <div class="empty-state__icon-wrap">
      <v-icon :color="iconColor" size="40">{{ icon }}</v-icon>
    </div>
    <h2 class="empty-state__title">{{ title }}</h2>
    <p v-if="subtitle" class="empty-state__subtitle">{{ subtitle }}</p>
    <div class="empty-state__action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 72px 32px;
  border-radius: 16px;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-on-surface), 0.015);
  margin-top: 8px;
}

.empty-state__icon-wrap {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  background: rgba(var(--v-theme-primary), 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
  border: 1px solid rgba(var(--v-theme-primary), 0.15);
}

.empty-state__title {
  font-size: 1.1rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.85);
  margin-bottom: 8px;
}

.empty-state__subtitle {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  max-width: 360px;
  line-height: 1.6;
  margin-bottom: 24px;
}

.empty-state__action {
  margin-top: 4px;
}
</style>

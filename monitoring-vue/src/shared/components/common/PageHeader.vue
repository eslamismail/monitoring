<script setup lang="ts">
interface Props {
  title: string;
  subtitle?: string;
}
defineProps<Props>();
defineSlots<{ actions(): any }>();
</script>

<template>
  <div class="page-header">
    <div class="page-header__left">
      <h1 class="page-header__title">{{ title }}</h1>
      <p v-if="subtitle" class="page-header__subtitle">{{ subtitle }}</p>
    </div>
    <div class="page-header__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 28px;
}

@media (max-width: 600px) {
  .page-header {
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
  }
}

.page-header__title {
  font-size: 1.5rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: rgba(var(--v-theme-on-background), 0.95);
  margin-bottom: 4px;
  line-height: 1.2;
}

@media (max-width: 600px) {
  .page-header__title {
    font-size: 1.25rem;
  }
}

.page-header__subtitle {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-background), 0.45);
  margin: 0;
  font-weight: 400;
}

.page-header__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

@media (max-width: 600px) {
  .page-header__actions {
    justify-content: center;
    width: 100%;
  }
}
</style>

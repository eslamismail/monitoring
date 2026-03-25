<script setup lang="ts">
interface Props {
  title: string;
  subtitle?: string;
}

defineProps<Props>();

defineSlots<{
  actions(): any;
}>();
</script>

<template>
  <div class="d-flex flex-wrap align-center justify-space-between mb-6">
    <div>
      <h1 class="text-h4 font-weight-bold mb-1">{{ title }}</h1>
      <p v-if="subtitle" class="text-body-2 text-medium-emphasis mb-0">
        {{ subtitle }}
      </p>
    </div>
    <div class="d-flex align-center gap-3 mt-3 mt-md-0">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.gap-3 {
  gap: 12px;
}
</style>

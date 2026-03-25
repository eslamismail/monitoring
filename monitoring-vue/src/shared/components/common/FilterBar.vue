<template>
  <div class="filter-bar mb-6">
    <v-row align="center" dense>
      <slot />
    </v-row>
  </div>
</template>

<style scoped>
.filter-bar {
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
  border-radius: 14px;
  padding: 14px 16px;
}
</style>

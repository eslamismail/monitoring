<template>
  <v-icon :color="color" :size="size">mdi-pulse</v-icon>
</template>

<script setup>
defineProps({
  color: {
    type: String,
    default: "primary",
  },
  size: {
    type: [String, Number],
    default: 24,
  },
});
</script>

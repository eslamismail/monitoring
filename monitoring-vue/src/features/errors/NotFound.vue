<script setup>
import { useRouter } from "vue-router";
import PageHeader from "@common/PageHeader.vue";

const router = useRouter();
</script>

<template>
  <div class="d-flex align-center justify-center fill-height">
    <div class="text-center mt-12">
      <v-icon size="100" color="primary" class="mb-6"
        >mdi-emoticon-sad-outline</v-icon
      >
      <h1 class="text-h2 font-weight-bold mb-2">404</h1>
      <PageHeader
        title="Page Not Found"
        subtitle="The page you are looking for doesn't exist or has been moved."
        class="mb-6"
      />
      <v-btn
        color="primary"
        size="large"
        prepend-icon="mdi-home"
        @click="router.push({ name: 'dashboard' })"
      >
        Go to Dashboard
      </v-btn>
    </div>
  </div>
</template>

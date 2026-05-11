<template>
  <div>
    {{ data }}
  </div>
</template>

<script setup>
import axios from "@/shared/utils/axios";
import { ref, onMounted } from "vue";

const data = ref(null);

async function getData() {
  const response = await axios.get("/devices/1/test-agent");
  data.value = response;
}

onMounted(() => {
  getData();
});
</script>

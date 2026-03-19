<script setup>
import { inject } from "vue";
import DeviceProcesses from "../partials/DeviceProcesses.vue";

const { device } = inject("deviceContext");
</script>

<template>
  <DeviceProcesses :device="device" />
</template>

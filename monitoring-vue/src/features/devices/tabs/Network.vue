<script setup>
import { inject } from "vue";
import DeviceNetwork from "../partials/DeviceNetwork.vue";

const { liveNetworkStats } = inject("deviceContext");
</script>

<template>
  <DeviceNetwork :network-metrics="liveNetworkStats" />
</template>

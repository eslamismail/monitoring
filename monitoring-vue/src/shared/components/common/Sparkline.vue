<script setup lang="ts">
import { computed } from "vue";
import { Line } from "vue-chartjs";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
);

const props = defineProps<{
  data: number[];
  color?: string;
}>();

const chartData = computed(() => ({
  labels: props.data.map((_, i) => i),
  datasets: [
    {
      data: props.data,
      borderColor: props.color
        ? `rgb(var(--v-theme-${props.color}))`
        : "#10b981",
      borderWidth: 1.5,
      pointRadius: 0,
      tension: 0.4,
      fill: false,
    },
  ],
}));

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false }, tooltip: { enabled: false } },
  scales: {
    x: { display: false },
    y: { display: false, min: 0, max: 100 },
  },
};
</script>

<template>
  <div class="sparkline-wrapper">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>

<style scoped>
.sparkline-wrapper {
  width: 100%;
  height: 100%;
}
</style>

<script setup>
import { computed } from "vue";
import { Bar } from "vue-chartjs";
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
} from "chart.js";
import { useChartOptions } from "@composables/useChartOptions";

ChartJS.register(
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
);

const props = defineProps({
  featureImportance: {
    type: Object,
    default: () => ({}),
  },
});

const { isDark } = useChartOptions();

const chartData = computed(() => {
  const labels = Object.keys(props.featureImportance).map((k) =>
    k.toUpperCase(),
  );
  const data = Object.values(props.featureImportance);

  return {
    labels,
    datasets: [
      {
        label: "Impact %",
        data,
        backgroundColor: [
          "#38BDF8", // CPU - Sky
          "#A78BFA", // RAM - Violet
          "#34D399", // Disk - Emerald
          "#FBBF24", // Net - Amber
          "#F472B6", // Other
        ],
        borderRadius: 6,
        borderSkipped: false,
        barThickness: 12,
      },
    ],
  };
});

const chartOptions = computed(() => ({
  indexAxis: "y",
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: isDark.value
        ? "rgba(22, 32, 50, 0.95)"
        : "rgba(255, 255, 255, 0.95)",
      titleColor: isDark.value ? "#94A3B8" : "#64748B",
      bodyColor: isDark.value ? "#E2E8F0" : "#1E293B",
      borderColor: isDark.value ? "#1E3048" : "#E2E8F0",
      borderWidth: 1,
      callbacks: {
        label: (ctx) => `Impact: ${ctx.parsed.x}%`,
      },
    },
  },
  scales: {
    x: {
      min: 0,
      max: 100,
      grid: {
        display: false,
      },
      ticks: {
        color: isDark.value ? "#94A3B8" : "#64748B",
        font: { size: 10 },
        callback: (val) => `${val}%`,
      },
    },
    y: {
      grid: {
        display: false,
      },
      ticks: {
        color: isDark.value ? "#E2E8F0" : "#1E293B",
        font: { size: 11, weight: "bold" },
      },
    },
  },
}));
</script>

<template>
  <div style="height: 180px">
    <Bar :data="chartData" :options="chartOptions" />
  </div>
</template>

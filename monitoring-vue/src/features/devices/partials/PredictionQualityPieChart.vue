<script setup>
import { computed } from "vue";
import { Pie } from "vue-chartjs";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
} from "chart.js";
import { useChartOptions } from "@composables/useChartOptions";

ChartJS.register(ArcElement, Tooltip, Legend);

const props = defineProps({
  history: {
    type: Array,
    required: true,
  },
});

const { isDark } = useChartOptions();

const chartData = computed(() => {
  const counts = {
    EXCELLENT: 0,
    GOOD: 0,
    FAIR: 0,
    POOR: 0,
  };

  props.history.forEach((item) => {
    if (item.quality_label && counts[item.quality_label] !== undefined) {
      counts[item.quality_label]++;
    }
  });

  return {
    labels: ["Excellent", "Good", "Fair", "Poor"],
    datasets: [
      {
        data: [counts.EXCELLENT, counts.GOOD, counts.FAIR, counts.POOR],
        backgroundColor: ["#2196F3", "#4CAF50", "#FFC107", "#F44336"],
        borderColor: isDark.value ? "#1E293B" : "#FFFFFF",
        borderWidth: 2,
      },
    ],
  };
});

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: "bottom",
      labels: {
        color: isDark.value ? "#94A3B8" : "#64748B",
        padding: 20,
        font: { size: 12 },
      },
    },
    tooltip: {
      callbacks: {
        label: (context) => {
          const label = context.label || "";
          const value = context.parsed || 0;
          const total = context.dataset.data.reduce((a, b) => a + b, 0);
          const percentage = ((value / total) * 100).toFixed(1);
          return `${label}: ${value} (${percentage}%)`;
        },
      },
    },
  },
}));
</script>

<template>
  <div style="height: 300px">
    <Pie :data="chartData" :options="chartOptions" />
  </div>
</template>

<script setup>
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
  TimeScale,
} from "chart.js";
import moment from "moment";
import { useChartOptions } from "@composables/useChartOptions";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale,
);

const props = defineProps({
  history: {
    type: Array,
    required: true,
  },
});

const { baseLineOptions, createLineDataset } = useChartOptions();

const chartData = computed(() => {
  const sorted = [...props.history].sort(
    (a, b) => new Date(a.created_at) - new Date(b.created_at),
  );

  return {
    datasets: [
      createLineDataset(
        "Impact (Predicted Users)",
        sorted.map((item) => ({
          x: moment(item.created_at).valueOf(),
          y: Number(item.predicted_users),
        })),
        "#FF9800",
        "#FFB74D",
      ),
    ],
  };
});

const chartOptions = computed(() => {
  const opts = { ...baseLineOptions.value };
  if (opts.scales?.x?.time) {
    opts.scales.x.time.unit = undefined;
  }
  if (opts.scales?.y) {
    opts.scales.y.min = 0;
    opts.scales.y.max = undefined;
    opts.scales.y.title = { display: true, text: "Users" };
    opts.scales.y.ticks = {
      ...opts.scales.y.ticks,
      callback: (val) => Math.floor(Number(val)),
    };
  }
  return opts;
});
</script>

<template>
  <div style="height: 300px">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>

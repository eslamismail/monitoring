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

const { baseLineOptions, createLineDataset, metricColors } = useChartOptions();

const chartData = computed(() => {
  const sorted = [...props.history].sort(
    (a, b) =>
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );

  return {
    datasets: [
      createLineDataset(
        "Predicted Life (Hours)",
        sorted.map((item) => ({
          x: moment(item.created_at).valueOf(),
          y: Number(item.predicted_hours),
        })),
        metricColors.cpu.light,
        metricColors.cpu.dark,
      ),
      createLineDataset(
        "Anomaly Score",
        sorted.map((item) => ({
          x: moment(item.created_at).valueOf(),
          y: Number(item.anomaly_score) * 100,
        })),
        "#FF5252",
        "rgba(255, 82, 82, 0.1)",
      ),
      {
        label: "Prediction Quality",
        data: sorted.map((item) => {
          const mapping = { EXCELLENT: 100, GOOD: 75, FAIR: 50, POOR: 25 };
          return {
            x: moment(item.created_at).valueOf(),
            y: mapping[item.quality_label] || 0,
          };
        }),
        borderColor: "#4CAF50",
        backgroundColor: "transparent",
        borderWidth: 2,
        stepped: true,
        pointRadius: 2,
      },
    ],
  };
});

const chartOptions = computed(function () {
  const opts = { ...baseLineOptions.value };

  // Update scales
  const scales = opts.scales ? { ...opts.scales } : {};
  const x = scales.x ? { ...scales.x } : {};
  const time = x.time ? { ...x.time } : {};
  time.unit = undefined;
  x.time = time;
  scales.x = x;

  const y = scales.y ? { ...scales.y } : {};
  y.min = undefined;
  y.max = undefined;
  y.title = { display: true, text: "Value" };
  y.ticks = {
    ...y.ticks,
    callback: function (val) {
      return val;
    },
  };
  scales.y = y;
  opts.scales = scales;

  // Update plugins
  const plugins = opts.plugins ? { ...opts.plugins } : {};
  const tooltip = plugins.tooltip ? { ...plugins.tooltip } : {};
  const callbacks = tooltip.callbacks ? { ...tooltip.callbacks } : {};

  callbacks.label = function (context) {
    let label = context.dataset.label || "";
    if (label) label += ": ";
    if (context.parsed.y !== null) {
      if (context.datasetIndex === 0) {
        label += context.parsed.y.toFixed(2) + " h";
      } else if (context.datasetIndex === 1) {
        label += context.parsed.y.toFixed(1) + "%";
      } else if (context.datasetIndex === 2) {
        const reverseMapping = {
          100: "Excellent",
          75: "Good",
          50: "Fair",
          25: "Poor",
        };
        label += reverseMapping[context.parsed.y] || "Unknown";
      }
    }
    return label;
  };

  tooltip.callbacks = callbacks;
  plugins.tooltip = tooltip;
  opts.plugins = plugins;

  return opts;
});
</script>

<template>
  <div style="height: 400px">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>

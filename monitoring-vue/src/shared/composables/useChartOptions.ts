import { computed } from "vue";
import { useTheme } from "vuetify";

export function useChartOptions() {
  const theme = useTheme();
  const isDark = computed(() => theme.global.current.value.dark);

  const metricColors = {
    cpu: { light: "#0284C7", dark: "#38BDF8" },
    memory: { light: "#7C3AED", dark: "#A78BFA" },
    disk: { light: "#10B981", dark: "#34D399" },
    active_users: { light: "#F59E0B", dark: "#FBBF24" },
  };

  /**
   * Build a Chart.js dataset for a filled line chart.
   */
  const createLineDataset = (
    label: string,
    data: { x: number; y: number }[],
    lightColor: string,
    darkColor: string,
  ) => {
    const color = isDark.value ? darkColor : lightColor;
    return {
      label,
      data,
      borderColor: color,
      backgroundColor: `${color}33`,
      fill: true,
      tension: 0.4,
      pointRadius: 0,
      pointHitRadius: 8,
      borderWidth: 2.5,
    };
  };

  /**
   * Base Chart.js options for time-series line charts.
   */
  const baseLineOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    interaction: {
      mode: "index" as const,
      intersect: false,
    },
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
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          label: (ctx: any) =>
            `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}%`,
        },
      },
    },
    scales: {
      x: {
        type: "time" as const,
        time: {
          unit: "second" as const,
          displayFormats: { second: "HH:mm:ss" },
          tooltipFormat: "MMM d, HH:mm:ss",
        },
        ticks: {
          color: isDark.value ? "#94A3B8" : "#64748B",
          font: { size: 9 },
          maxTicksLimit: 5,
          maxRotation: 0,
        },
        grid: {
          display: false,
        },
        border: { display: false },
      },
      y: {
        min: 0,
        max: 100,
        ticks: {
          color: isDark.value ? "#94A3B8" : "#64748B",
          font: { size: 9 },
          maxTicksLimit: 5,
          callback: (val: string | number) => `${Number(val)}%`,
        },
        grid: {
          color: isDark.value
            ? "rgba(30, 48, 72, 0.4)"
            : "rgba(226, 232, 240, 0.4)",
          lineWidth: 1,
        },
        border: { display: false },
      },
    },
  }));

  return { isDark, baseLineOptions, createLineDataset, metricColors };
}

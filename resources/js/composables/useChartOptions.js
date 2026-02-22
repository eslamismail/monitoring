/**
 * Composable: useChartOptions
 *
 * Provides theme-aware Highcharts base configuration shared between
 * Dashboard.vue and Devices/Show.vue. Eliminates ~100 lines of
 * duplicated chart config per file.
 */
import { computed } from "vue";
import { useTheme } from "vuetify";
import moment from "moment";

export function useChartOptions() {
    const theme = useTheme();
    const isDark = computed(() => theme.global.current.value.dark);

    /** Shared base options for time-series area/line charts */
    const baseOptions = computed(() => ({
        chart: {
            backgroundColor: "transparent",
            style: { fontFamily: "Inter, sans-serif" },
        },
        title: { text: null },
        credits: { enabled: false },
        xAxis: {
            type: "datetime",
            labels: {
                style: { color: isDark.value ? "#94A3B8" : "#64748B" },
                formatter() {
                    return moment(this.value).format("HH:mm");
                },
            },
            lineColor: isDark.value ? "#1E3048" : "#CBD5E1",
            tickColor: isDark.value ? "#1E3048" : "#CBD5E1",
            gridLineColor: isDark.value ? "#1E3048" : "#F1F5F9",
            gridLineWidth: 0,
        },
        yAxis: {
            title: { text: null },
            labels: {
                style: { color: isDark.value ? "#94A3B8" : "#64748B" },
                format: "{value}%",
            },
            gridLineColor: isDark.value ? "#1E3048" : "#E2E8F0",
            max: 100,
            min: 0,
        },
        tooltip: {
            shared: true,
            useHTML: true,
            borderRadius: 8,
            backgroundColor: isDark.value
                ? "rgba(22, 32, 50, 0.95)"
                : "rgba(255, 255, 255, 0.95)",
            borderColor: isDark.value ? "#1E3048" : "#E2E8F0",
            borderWidth: 1,
            shadow: !isDark.value,
            style: {
                fontSize: "12px",
                color: isDark.value ? "#E2E8F0" : "#1E293B",
            },
            formatter() {
                const sub = isDark.value ? "#94A3B8" : "#64748B";
                const txt = isDark.value ? "#E2E8F0" : "#1E293B";
                let s = `<span style="font-size: 10px; color: ${sub}">${moment(
                    this.x,
                ).format("MMM D, HH:mm:ss")}</span><br/>`;
                this.points.forEach((point) => {
                    s += `<span style="color:${point.color}">\u25CF</span> <span style="color: ${txt}">${point.series.name}: <b>${point.y.toFixed(1)}%</b></span><br/>`;
                });
                return s;
            },
        },
        legend: {
            enabled: false,
            itemStyle: { color: isDark.value ? "#CBD5E1" : "#374151" },
            itemHoverStyle: { color: isDark.value ? "#F1F5F9" : "#111827" },
        },
        plotOptions: {
            series: {
                lineWidth: 2.5,
                marker: { enabled: false },
                states: { hover: { lineWidth: 3.5 } },
            },
            area: {
                fillOpacity: 0.2,
                marker: { enabled: false, radius: 2 },
                lineWidth: 2.5,
                states: { hover: { lineWidth: 3.5 } },
                threshold: null,
            },
        },
    }));

    /**
     * Create a themed area series definition.
     * @param {string} name  — Series label
     * @param {Array}  data  — [[timestamp, value], ...]
     * @param {string} lightColor — Hex color for light theme
     * @param {string} darkColor  — Hex color for dark theme
     */
    const createAreaSeries = (name, data, lightColor, darkColor) => ({
        type: "area",
        name,
        data,
        color: isDark.value ? darkColor : lightColor,
        fillColor: {
            linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
            stops: [
                [0, isDark.value ? `${darkColor}4D` : `${lightColor}4D`], // 30% opacity
                [1, isDark.value ? `${darkColor}00` : `${lightColor}00`], //  0% opacity
            ],
        },
    });

    /** Color palette constants for each metric type */
    const metricColors = {
        cpu: { light: "#0284C7", dark: "#38BDF8" },
        memory: { light: "#7C3AED", dark: "#A78BFA" },
        gpu: { light: "#DB2777", dark: "#F472B6" },
    };

    return { isDark, baseOptions, createAreaSeries, metricColors };
}

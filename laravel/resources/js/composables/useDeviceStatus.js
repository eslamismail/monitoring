/**
 * Composable: useDeviceStatus
 *
 * Centralizes device-status and alert-severity color/icon mappings.
 * Replaces duplicated helper functions across Dashboard, Devices, Alerts, and Incidents pages.
 */
export function useDeviceStatus() {
    /** Map device status → Vuetify color token */
    const getStatusColor = (status) => {
        const colors = {
            online: "success",
            offline: "grey",
            warning: "warning",
            critical: "error",
            unknown: "grey",
        };
        return colors[status] || "grey";
    };

    /** Map device status → MDI icon name */
    const getStatusIcon = (status) => {
        const icons = {
            online: "mdi-check-circle",
            offline: "mdi-power-off",
            warning: "mdi-alert",
            critical: "mdi-alert-octagon",
            unknown: "mdi-help-circle",
        };
        return icons[status] || "mdi-help-circle";
    };

    /** Map alert/incident severity → Vuetify color token */
    const getSeverityColor = (severity) => {
        const colors = {
            info: "info",
            warning: "warning",
            critical: "error",
        };
        return colors[severity] || "grey";
    };

    /** Map alert/incident severity → MDI icon name */
    const getSeverityIcon = (severity) => {
        const icons = {
            info: "mdi-information",
            warning: "mdi-alert",
            critical: "mdi-alert-octagon",
        };
        return icons[severity] || "mdi-alert";
    };

    /** Map a percentage metric value to a threshold color */
    const getMetricColor = (value) => {
        if (value > 90) return "error";
        if (value > 75) return "warning";
        return "success";
    };

    /** Map incident status → Vuetify color token */
    const getIncidentStatusColor = (status) => {
        const colors = {
            open: "error",
            acknowledged: "warning",
            resolved: "success",
        };
        return colors[status] || "grey";
    };

    /** Map incident status → MDI icon name */
    const getIncidentStatusIcon = (status) => {
        const icons = {
            open: "mdi-alert-circle",
            acknowledged: "mdi-eye",
            resolved: "mdi-check-circle",
        };
        return icons[status] || "mdi-help-circle";
    };

    return {
        getStatusColor,
        getStatusIcon,
        getSeverityColor,
        getSeverityIcon,
        getMetricColor,
        getIncidentStatusColor,
        getIncidentStatusIcon,
    };
}

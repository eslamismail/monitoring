/**
 * Composable: useFormatters
 *
 * Shared formatting utilities used across Devices/Show, DeviceProcesses,
 * DeviceNetwork, and other components.
 */
export function useFormatters() {
    /** Format bytes into human-readable string (B, KB, MB, GB, etc.) */
    const formatBytes = (bytes) => {
        if (bytes === 0 || bytes === null || bytes === undefined) return "0 B";
        const k = 1024;
        const sizes = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
    };

    /** Format a metric value based on its type */
    const formatValue = (type, value) => {
        if (value === null || value === undefined) return "—";

        switch (type) {
            case "cpu":
            case "memory":
            case "disk":
            case "gpu":
                return `${parseFloat(value).toFixed(1)}%`;
            case "uptime":
                return formatUptime(value);
            default:
                return value;
        }
    };

    /** Format seconds into a human-readable uptime string */
    const formatUptime = (seconds) => {
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor((seconds % 86400) / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        if (days > 0) return `${days}d ${hours}h`;
        if (hours > 0) return `${hours}h ${mins}m`;
        return `${mins}m`;
    };

    /** Map alert operator code to human-readable label */
    const getOperatorLabel = (op) => {
        const labels = {
            gt: "greater than",
            gte: "at least",
            lt: "less than",
            lte: "at most",
            eq: "equals",
        };
        return labels[op] || op;
    };

    /** Map alert operator code to symbol */
    const getOperatorSymbol = (op) => {
        const symbols = { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=" };
        return symbols[op] || op;
    };

    return {
        formatBytes,
        formatValue,
        formatUptime,
        getOperatorLabel,
        getOperatorSymbol,
    };
}

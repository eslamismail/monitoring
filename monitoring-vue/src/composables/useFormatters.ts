export function useFormatters() {
    const getOperatorLabel = (operator) => {
        const operators = {
            ">": "Greater than",
            "<": "Less than",
            ">=": "Greater than or equal to",
            "<=": "Less than or equal to",
            "==": "Equals",
            "!=": "Does not equal",
        };
        return operators[operator] || operator;
    };

    const formatBytes = (bytes) => {
        if (!bytes) return "0 B";
        const k = 1024;
        const sizes = ["B", "KB", "MB", "GB", "TB"];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
    };

    const formatDuration = (seconds) => {
        if (!seconds) return "0s";
        const d = Math.floor(seconds / 86400);
        const h = Math.floor((seconds % 86400) / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);

        const parts = [];
        if (d > 0) parts.push(`${d}d`);
        if (h > 0) parts.push(`${h}h`);
        if (m > 0) parts.push(`${m}m`);
        if (s > 0 || parts.length === 0) parts.push(`${s}s`);

        return parts.slice(0, 2).join(" ");
    };

    return { getOperatorLabel, formatBytes, formatDuration };
}

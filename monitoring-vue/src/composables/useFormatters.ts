import { formatUptime } from "@utils/format";

export function useFormatters() {
  const getOperatorLabel = (operator: string) => {
    const operators: { [key: string]: string } = {
      ">": "Greater than",
      "<": "Less than",
      ">=": "Greater than or equal to",
      "<=": "Less than or equal to",
      "==": "Equals",
      "!=": "Does not equal",
    };
    return operators[operator] || operator;
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  /**
   * Re-export from utils/format to avoid duplication.
   * The standalone `formatDuration` that was here was identical
   * to `formatUptime` — now we use the single source of truth.
   */
  const formatDuration = formatUptime;

  return { getOperatorLabel, formatBytes, formatDuration, formatUptime };
}

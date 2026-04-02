import { formatUptime, formatBytes } from "@utils/format";

export function useFormatters() {
  const getOperatorLabel = (operator: string) => {
    const operators: Record<string, string> = {
      ">": "Greater than",
      "<": "Less than",
      ">=": "Greater than or equal to",
      "<=": "Less than or equal to",
      "==": "Equals",
      "!=": "Does not equal",
    };
    return operators[operator] || operator;
  };

  return {
    getOperatorLabel,
    formatBytes,
    formatDuration: formatUptime,
    formatUptime,
  };
}

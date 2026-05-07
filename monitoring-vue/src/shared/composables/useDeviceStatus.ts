export function useDeviceStatus() {
  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      online: "success",
      offline: "grey",
      warning: "warning",
      critical: "error",
      unknown: "grey",
    };
    return colors[status] || "grey";
  };

  const getStatusIcon = (status: string) => {
    const icons: Record<string, string> = {
      online: "mdi-check-circle",
      offline: "mdi-power-off",
      warning: "mdi-alert",
      critical: "mdi-alert-octagon",
      unknown: "mdi-help-circle",
    };
    return icons[status] || "mdi-help-circle";
  };

  const getSeverityColor = (severity: string) => {
    const colors: Record<string, string> = {
      info: "info",
      warning: "warning",
      critical: "error",
    };
    return colors[severity] || "grey";
  };

  const getSeverityIcon = (severity: string) => {
    const icons: Record<string, string> = {
      info: "mdi-information",
      warning: "mdi-alert",
      critical: "mdi-alert-octagon",
    };
    return icons[severity] || "mdi-alert";
  };

  const getMetricColor = (value: number) => {
    if (value > 90) return "error";
    if (value > 75) return "warning";
    return "success";
  };

  const getIncidentStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      open: "error",
      acknowledged: "warning",
      resolved: "success",
    };
    return colors[status] || "grey";
  };

  const getIncidentStatusIcon = (status: string) => {
    const icons: Record<string, string> = {
      open: "mdi-alert-circle",
      acknowledged: "mdi-eye",
      resolved: "mdi-check-circle",
    };
    return icons[status] || "mdi-help-circle";
  };

  const hasAcknowledgedIssues = (device: any) => {
    const open = Number(device.open_incidents_count || 0);
    const ack = Number(device.acknowledged_incidents_count || 0);
    return open === 0 && ack > 0;
  };

  const getEffectiveStatus = (device: any) => {
    if (!device) return "unknown";
    if (device.status === "disabled") return "disabled";
    if (device.status === "offline") return "offline";

    if (hasAcknowledgedIssues(device)) {
      return "online";
    }
    return device.status;
  };

  return {
    getStatusColor,
    getStatusIcon,
    getSeverityColor,
    getSeverityIcon,
    getMetricColor,
    getIncidentStatusColor,
    getIncidentStatusIcon,
    getEffectiveStatus,
    hasAcknowledgedIssues,
  };
}

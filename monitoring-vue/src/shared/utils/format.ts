import moment from "moment";

export const formatUptime = (seconds: number): string => {
  if (seconds === null || seconds === undefined) return "—";

  const years = Math.floor(seconds / (365 * 24 * 3600));
  const remainingAfterYears = seconds % (365 * 24 * 3600);

  const months = Math.floor(remainingAfterYears / (30 * 24 * 3600));
  const remainingAfterMonths = remainingAfterYears % (30 * 24 * 3600);

  const days = Math.floor(remainingAfterMonths / (24 * 3600));
  const hours = Math.floor((remainingAfterMonths % (24 * 3600)) / 3600);
  const minutes = Math.floor((remainingAfterMonths % 3600) / 60);
  const secs = Math.floor(remainingAfterMonths % 60);

  const parts = [];
  if (years > 0) parts.push(`${years}y`);
  if (months > 0) parts.push(`${months}mo`);
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);

  // Omit seconds if the duration is 1 day or more (i.e. has years, months, or days)
  const hasDayOrMore =
    years > 0 || months > 0 || days > 0 || hours > 0 || minutes > 0;
  if (!hasDayOrMore) {
    if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
  }

  return parts.join(" ");
};

export const getCountdownParts = (seconds: number) => {
  if (seconds === null || seconds === undefined) return null;

  const months = Math.floor(seconds / (30 * 24 * 3600));
  const remainingSeconds = months > 0 ? seconds % (30 * 24 * 3600) : seconds;

  const days = Math.floor(remainingSeconds / (24 * 3600));
  const hours = Math.floor((remainingSeconds % (24 * 3600)) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const secs = Math.floor(remainingSeconds % 60);

  return { months, days, hours, minutes, seconds: secs };
};

export const formatHoursHuman = (hours: number | null | undefined): string => {
  if (hours === null || hours === undefined) return "—";
  if (hours <= 0) return "0h";

  const totalMinutes = Math.round(hours * 60);

  const minutesInYear = 365 * 24 * 60;
  const minutesInMonth = 30 * 24 * 60;
  const minutesInDay = 24 * 60;

  const years = Math.floor(totalMinutes / minutesInYear);
  const remainingAfterYears = totalMinutes % minutesInYear;

  const months = Math.floor(remainingAfterYears / minutesInMonth);
  const remainingAfterMonths = remainingAfterYears % minutesInMonth;

  const days = Math.floor(remainingAfterMonths / minutesInDay);
  const remainingAfterDays = remainingAfterMonths % minutesInDay;

  const hrs = Math.floor(remainingAfterDays / 60);
  const mins = remainingAfterDays % 60;

  const parts: string[] = [];

  if (years > 0) parts.push(`${years}yr`);
  if (months > 0) parts.push(`${months}mo`);
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0) parts.push(`${hrs}h`);

  // show minutes only for shorter durations
  if (mins > 0 && years === 0 && months === 0 && days === 0) {
    parts.push(`${mins}m`);
  }

  return parts.length ? parts.join(" ") : "0h";
};

export const formatDaysHuman = (days: number | null | undefined): string => {
  if (days === null || days === undefined) return "—";
  if (days <= 0) return "0 days";

  const totalMinutes = Math.round(days * 24 * 60);
  const d = Math.floor(totalMinutes / (24 * 60));
  const h = Math.floor((totalMinutes % (24 * 60)) / 60);
  const m = totalMinutes % 60;

  const parts = [];
  if (d > 0) parts.push(`${d} day${d > 1 ? "s" : ""}`);
  if (h > 0) parts.push(`${h} hour${h > 1 ? "s" : ""}`);
  if (m > 0) parts.push(`${m} minute${m > 1 ? "s" : ""}`);

  return parts.join(", ") || "0 minutes";
};

export const formatDate = (date: any): string => {
  if (!date) return "—";
  return moment(date).format("MMM D, YYYY");
};

export const formatDateTime = (date: any): string => {
  if (!date) return "—";
  return moment(date).format("MMM D, YYYY, hh:mm A");
};

export const formatTimeOnly = (date: any): string => {
  if (!date) return "—";
  return moment(date).format("hh:mm:ss A");
};

export const formatRelativeTime = (date: any): string => {
  if (!date) return "—";
  return moment(date).fromNow();
};

export const formatShortDate = (date: any): string => {
  if (!date) return "—";
  return moment(date).format("MMM D");
};

export const formatPreciseDateTime = (date: any): string => {
  if (!date) return "—";
  return moment(date).format("YYYY-MM-DD HH:mm:ss.SSS");
};

export const formatBytes = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
};

export const formatDiskSpace = (metadataStr: any): string => {
  if (!metadataStr) return "";
  let meta = metadataStr;
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch (e) {
      return "";
    }
  }

  if (meta.total_kb !== undefined) {
    const usedBytes = (Number(meta.used_kb) || 0) * 1024;
    const totalBytes = (Number(meta.total_kb) || 0) * 1024;
    return `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)}`;
  }

  if (meta.total_blocks !== undefined) {
    const blockSize = Number(meta.allocation_units) || 4096;
    const usedBytes = (Number(meta.used_blocks) || 0) * blockSize;
    const totalBytes = (Number(meta.total_blocks) || 0) * blockSize;
    return `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)}`;
  }

  if (meta.total !== undefined && meta.used !== undefined) {
    const total = Number(meta.total);
    const used = Number(meta.used);
    return `${formatBytes(used)} / ${formatBytes(total)}`;
  }

  return "";
};

export const formatValue = (
  type: string,
  value: any,
  uptimeData?: any,
  currentTime?: any,
): string => {
  if (type === "uptime") {
    if (
      !uptimeData ||
      uptimeData.value === null ||
      uptimeData.value === undefined
    )
      return "—";

    const baseValue = Number(uptimeData.value);
    if (isNaN(baseValue)) return "—";

    const collectedAt = moment(
      uptimeData.collected_at || uptimeData.timestamp,
    ).valueOf();

    if (isNaN(collectedAt)) return "—";

    const elapsed = currentTime
      ? Math.floor((currentTime.valueOf() - collectedAt) / 1000)
      : 0;
    const currentUptime = Math.max(0, baseValue + elapsed);

    return formatUptime(currentUptime);
  }
  if (value === null || value === undefined) return "—";

  if (
    type === "active_users" ||
    type === "http_users" ||
    type === "https_users"
  ) {
    return `${Number(value)}`;
  }

  if (type === "database") {
    return `${Number(value)}`;
  }

  if (
    type === "cpu" ||
    type === "memory" ||
    type === "disk" ||
    type === "custom"
  ) {
    return `${parseFloat(value).toFixed(1)}%`;
  }

  return `${value}`;
};

/** Human-readable duration from seconds, e.g. 42s, 3m 12s, 1h 05m. */
export const formatTrainingDuration = (seconds: number | null | undefined): string => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
};

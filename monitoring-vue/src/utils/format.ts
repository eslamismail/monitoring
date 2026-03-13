export const formatUptime = (seconds: number): string => {
  if (seconds === null || seconds === undefined) return "—";

  const months = Math.floor(seconds / (30 * 24 * 3600));
  const remainingSeconds = months > 0 ? seconds % (30 * 24 * 3600) : seconds;

  const days = Math.floor(remainingSeconds / (24 * 3600));
  const hours = Math.floor((remainingSeconds % (24 * 3600)) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const secs = Math.floor(remainingSeconds % 60);

  const parts = [];
  if (months > 0) parts.push(`${months}mo`);
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);

  if (
    parts.length === 0 ||
    (months === 0 && days === 0 && hours === 0 && minutes < 5)
  ) {
    parts.push(`${secs}s`);
  }

  return parts.join(" ");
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

export const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

export const formatDateTime = (dateString: string | null | undefined): string => {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatTimeOnly = (dateString: string | number | null | undefined): string => {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
};

export const formatRelativeTime = (dateString: string | null | undefined): string => {
  if (!dateString) return "—";
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return "just now";
  
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;
  
  return formatDate(dateString);
};

export const formatShortDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "—";
  return new Date(dateString).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

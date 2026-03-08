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

  const minutesInMonth = 30 * 24 * 60;
  const minutesInDay = 24 * 60;

  const months = Math.floor(totalMinutes / minutesInMonth);
  const remainingAfterMonths = totalMinutes % minutesInMonth;

  const days = Math.floor(remainingAfterMonths / minutesInDay);
  const remainingAfterDays = remainingAfterMonths % minutesInDay;

  const hrs = Math.floor(remainingAfterDays / 60);
  const mins = remainingAfterDays % 60;

  const parts: string[] = [];

  if (months > 0) parts.push(`${months}mo`);
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0) parts.push(`${hrs}h`);

  // show minutes only for shorter durations
  if (mins > 0 && months === 0 && days === 0) {
    parts.push(`${mins}m`);
  }

  return parts.length ? parts.join(" ") : "0h";
};

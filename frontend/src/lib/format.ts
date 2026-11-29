const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Format a naive "YYYY-MM-DDTHH:mm:ss" timestamp as "Nov 23, 16:40".
 * Parsed by hand so server and client output are identical regardless of
 * locale or timezone (avoids hydration mismatches).
 */
export function formatDateTime(iso: string): string {
  const [date, time] = iso.split("T");
  const [, month, day] = date.split("-").map(Number);
  return `${months[month - 1]} ${day}, ${time.slice(0, 5)}`;
}

function toUtcMs(iso: string): number {
  const [date, time] = iso.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm, ss = 0] = time.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, ss);
}

/** Minutes from `from` to `to` (negative when `to` is earlier). Timezone-independent. */
export function diffMinutes(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 60000);
}

/** Add minutes to a naive timestamp, returning a naive timestamp. */
export function shiftTimestamp(iso: string, minutes: number): string {
  return new Date(toUtcMs(iso) + minutes * 60000).toISOString().slice(0, 19);
}

/** "45m", "2h 15m", "1d 3h". */
export function formatDuration(totalMinutes: number): string {
  const m = Math.abs(Math.round(totalMinutes));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

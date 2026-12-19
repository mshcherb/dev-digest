const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatRelativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();

  if (diff < 0) {
    throw new RangeError('date is in the future');
  }
  if (diff < MINUTE) {
    return 'just now';
  }
  if (diff < HOUR) {
    const minutes = Math.floor(diff / MINUTE);
    return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  }
  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR);
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }
  if (diff < 2 * DAY) {
    return 'yesterday';
  }
  if (diff < 30 * DAY) {
    return `${Math.floor(diff / DAY)} days ago`;
  }
  return date.toISOString().slice(0, 10);
}

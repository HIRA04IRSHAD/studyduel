// Date helpers. All "day keys" are LOCAL dates formatted YYYY-MM-DD.
// Legacy data (pre-redesign) stored task dates as `new Date().toDateString()`
// e.g. "Sat Dec 05 2026" — `toDayKey` normalizes both formats.

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

export function todayKey() {
  return dayKey(new Date());
}

/** Parse a day key (YYYY-MM-DD) into a local Date at midnight. */
export function parseDay(key) {
  if (!key) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(key);
  return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Normalize any stored date value (day key, toDateString, timestamp) to a day key. */
export function toDayKey(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return dayKey(new Date(value));
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = parseDay(value);
  return d ? dayKey(d) : null;
}

export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Whole days from a to b (b - a), both day keys. */
export function diffDays(a, b) {
  const da = parseDay(a), db = parseDay(b);
  return Math.round((db - da) / 86400000);
}

/** Days from today until the given date (string or day key). Negative = past. */
export function daysUntil(dateLike) {
  const k = toDayKey(dateLike);
  if (!k) return null;
  return diffDays(todayKey(), k);
}

/** Monday-based weekday index: Mon=0 … Sun=6 */
export function weekdayIndex(key = todayKey()) {
  const d = parseDay(key).getDay();
  return d === 0 ? 6 : d - 1;
}

/** Day key of the Monday of the week containing `key`. */
export function startOfWeek(key = todayKey()) {
  return addDays(key, -weekdayIndex(key));
}

/** Week identifier = day key of that week's Monday. */
export function weekKey(key = todayKey()) {
  return startOfWeek(key);
}

/** Array of 7 day keys Mon..Sun for the week containing `key`. */
export function weekDays(key = todayKey()) {
  const s = startOfWeek(key);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

/** Array of `n` day keys ending at `end` (inclusive), oldest first. */
export function lastNDays(n, end = todayKey()) {
  return Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
}

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAY_LETTER = ["M", "T", "W", "T", "F", "S", "S"];

export function formatDay(key, opts = { weekday: "short", day: "numeric", month: "short" }) {
  const d = parseDay(key);
  return d ? d.toLocaleDateString("en-IN", opts) : "";
}

export function formatLongDate(key = todayKey()) {
  return formatDay(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function relativeDayLabel(key) {
  const diff = diffDays(todayKey(), key);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  return formatDay(key);
}

export function timeAgo(ts) {
  if (!ts) return "";
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatTime(ts) {
  return new Date(ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

/** 125 -> "2h 05m", 40 -> "40m" */
export function formatMinutes(min) {
  const m = Math.round(min || 0);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${pad(m % 60)}m`;
}

/** seconds -> "MM:SS" */
export function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Good night";
}

import type { MealType } from "@/types/nutrition";

const SG_TZ = "Asia/Singapore";

/**
 * Returns today's date in Singapore (UTC+8) as YYYY-MM-DD.
 */
export function getSgToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SG_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD string by deltaDays.
 */
export function shiftSgDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const day = String(utc.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the last N Singapore dates ending at endDate (inclusive), oldest first.
 */
export function getLastNDaysSg(n: number, endDate: string = getSgToday()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(shiftSgDate(endDate, -i));
  }
  return out;
}

/**
 * Formats YYYY-MM-DD into a short weekday/day label, e.g. "Sun, 6 Dec".
 */
export function formatSgDateLabel(dateStr: string): string {
  const today = getSgToday();
  if (dateStr === today) return "Today";
  if (dateStr === shiftSgDate(today, -1)) return "Yesterday";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0));
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function formatShortWeekday(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0));
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    weekday: "short",
  }).format(dt);
}

/**
 * Formats YYYY-MM-DD as a compact day+month label, e.g. "6 Dec".
 */
export function formatShortDayMonth(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0));
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TZ,
    day: "numeric",
    month: "short",
  }).format(dt);
}

/**
 * Returns the Sunday (YYYY-MM-DD) starting the calendar week containing `dateStr`.
 * (Sunday = 0, Monday = 1, ..., Saturday = 6)
 */
export function getSgWeekStartSunday(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = utc.getUTCDay(); // 0 = Sun ... 6 = Sat
  return shiftSgDate(dateStr, -dow);
}

/**
 * Returns the 7 consecutive YYYY-MM-DD dates (Sun -> Sat) starting at `weekStartSunday`.
 */
export function getSgWeekDates(weekStartSunday: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    out.push(shiftSgDate(weekStartSunday, i));
  }
  return out;
}

/**
 * Suggests a default meal type based on current Singapore local hour.
 */
export function suggestMealTypeBySgHour(now: Date = new Date()): MealType {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: SG_TZ,
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);

  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}

export function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

import type { Locale } from "@/i18n/locales";

// Formatting is done by hand (not Intl) so the server and every browser produce identical text:
// many browsers ship without Armenian date data, which would otherwise differ from Node's output.

const group = (n: number) => String(Math.trunc(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** 185000 → "185 000 ֏" (non-breaking spaces so it never wraps). */
export const money = (n: number) => `${n < 0 ? "−" : ""}${group(n)} ֏`;
/** For inputs: "185 000" with normal spaces, "" for 0. */
export const groupDigits = (n: number) => (n ? group(n).replace(/ /g, " ") : "");

const MONTHS: Record<Locale, string[]> = {
  hy: ["հնվ", "փտվ", "մրտ", "ապր", "մյս", "հնս", "հլս", "օգս", "սեպ", "հոկ", "նոյ", "դեկ"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** Armenia is UTC+4 all year (no daylight saving). */
const YEREVAN_OFFSET_MS = 4 * 3600_000;

function toDate(d: Date | string): Date {
  if (d instanceof Date) return d;
  return new Date(d.length === 10 ? `${d}T00:00:00Z` : d);
}

/** "1 Dec 2026" / "1 дек 2026" / "1 դեկ 2026". Plain dates (YYYY-MM-DD) are not shifted. */
export function fmtDate(d: Date | string, locale: Locale): string {
  const isPlainDate = typeof d === "string" ? d.length === 10 : d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  const x = isPlainDate ? toDate(d) : new Date(toDate(d).getTime() + YEREVAN_OFFSET_MS);
  return `${x.getUTCDate()} ${MONTHS[locale][x.getUTCMonth()]} ${x.getUTCFullYear()}`;
}

/** "1 Dec, 14:05" in Yerevan time. */
export function fmtDateTime(d: Date | string, locale: Locale): string {
  const x = new Date(toDate(d).getTime() + YEREVAN_OFFSET_MS);
  const hh = String(x.getUTCHours()).padStart(2, "0");
  const mm = String(x.getUTCMinutes()).padStart(2, "0");
  return `${x.getUTCDate()} ${MONTHS[locale][x.getUTCMonth()]}, ${hh}:${mm}`;
}

export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
export const hueOf = (id: string) => [...id].reduce((s, c) => s + c.charCodeAt(0) * 37, 0) % 360;
export const avgRating = (m: { ratingSum: number; ratingCount: number }) => (m.ratingCount ? m.ratingSum / m.ratingCount : 0);

/** Category → hue for photo placeholders (muted stone tones). */
export const CAT_HUE: Record<string, number> = {
  TILING: 205, PAINTING: 28, PLUMBING: 190, ELECTRICAL: 46, DRYWALL: 222,
  FLOORING: 30, WINDOWS_DOORS: 175, DEMOLITION: 8, FULL_RENOVATION: 262,
};

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { IntlShape } from "react-intl";

import { calendarDay, calendarDaysBetween, displayTimeZone } from "./calendar-day";
import { formatTimestampMessages as messages } from "./format-timestamp.messages";

/**
 * Times shown to people go through `intl`: it carries the language, time zone and clock they chose
 * in Preferences. `toLocaleString()` and `new Intl.DateTimeFormat(undefined)` follow the browser.
 *
 * In features, use these functions and `RelativeTime` instead of `intl.formatDate`, so that the
 * same moment reads the same on every screen. Which one to use is in DESIGN.md.
 */
export type TimestampIntl = Pick<
  IntlShape,
  "formatDate" | "formatMessage" | "formatRelativeTime" | "formatTime" | "locale" | "timeZone"
>;

/** An instant, or a day as `YYYY-MM-DD`, which is the same day for everybody. */
export type TimeValue = string | number | Date;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAYS_IN_WEEK = 7;
const DAYS_IN_MONTH = 30;
const DAYS_IN_YEAR = 365;

// The month is always a word. `dateStyle: "medium"` writes it as a number in German and Japanese.
/** The options of a day with its year, for a range of days. */
export const FULL_DAY = { month: "short", day: "numeric", year: "numeric" } as const;
const SHORT_DAY = { month: "short", day: "numeric" } as const;
const TIME = { hour: "numeric", minute: "2-digit" } as const;

const isDay = (value: TimeValue): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function read(value: TimeValue, intl: Pick<IntlShape, "timeZone">) {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  return { at, timeZone: isDay(value) ? "UTC" : displayTimeZone(intl) };
}

/** The date and time of an instant: `Dec 28, 2026, 7:29 AM`. Other text is returned as it is. */
export function formatTimestamp(
  value: TimeValue,
  intl: Pick<IntlShape, "formatDate">,
  { seconds = false }: { seconds?: boolean } = {},
): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return String(value);
  return intl.formatDate(at, { ...FULL_DAY, ...TIME, ...(seconds ? { second: "2-digit" } : {}) });
}

/** A day with its year: `Dec 28, 2026`. */
export function formatFullDay(
  value: TimeValue,
  intl: Pick<IntlShape, "formatDate" | "timeZone">,
): string {
  const time = read(value, intl);
  if (!time) return String(value);
  return intl.formatDate(time.at, { ...FULL_DAY, timeZone: time.timeZone });
}

function dayOptions(at: Date, timeZone: string, intl: Pick<IntlShape, "timeZone">, now: number) {
  const year = calendarDay(new Date(now), displayTimeZone(intl)).slice(0, 4);
  return { ...(calendarDay(at, timeZone).startsWith(year) ? SHORT_DAY : FULL_DAY), timeZone };
}

/** A day, with its year only when that is not this year: `Dec 12`, `Nov 4, 2025`. */
export function formatDay(
  value: TimeValue,
  intl: Pick<IntlShape, "formatDate" | "timeZone">,
  now = Date.now(),
): string {
  const time = read(value, intl);
  if (!time) return String(value);
  return intl.formatDate(time.at, dayOptions(time.at, time.timeZone, intl, now));
}

/** `formatDay` with the time of day, for a deadline or the next run: `Dec 31, 5:00 PM`. */
export function formatDayAndTime(
  value: TimeValue,
  intl: Pick<IntlShape, "formatDate" | "timeZone">,
  now = Date.now(),
): string {
  const time = read(value, intl);
  if (!time) return String(value);
  return intl.formatDate(time.at, { ...dayOptions(time.at, time.timeZone, intl, now), ...TIME });
}

/** The time of day alone, where the day is already clear: `7:29 AM`. */
export function formatTimeOfDay(
  value: TimeValue,
  intl: Pick<IntlShape, "formatTime">,
  { seconds = false }: { seconds?: boolean } = {},
): string {
  return intl.formatTime(value, { ...TIME, ...(seconds ? { second: "2-digit" } : {}) });
}

/** Browsers name some zones after a former name of the city. */
const RENAMED_CITIES: Record<string, string> = {
  "Asia/Calcutta": "Kolkata",
  "Asia/Katmandu": "Kathmandu",
  "Asia/Rangoon": "Yangon",
  "Asia/Saigon": "Ho Chi Minh",
  "Atlantic/Faeroe": "Faroe",
  "America/Godthab": "Nuuk",
  "Europe/Kiev": "Kyiv",
  "Pacific/Enderbury": "Kanton",
};

/** The zone of the times on screen, with its offset at that moment: `Ho Chi Minh (GMT+7)`. */
export function formatTimeZone(at: TimeValue, intl: Pick<IntlShape, "locale" | "timeZone">) {
  const timeZone = displayTimeZone(intl);
  if (timeZone === "UTC") return "UTC";
  const offset = new Intl.DateTimeFormat(intl.locale, { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(new Date(at))
    .find((part) => part.type === "timeZoneName")?.value;
  const city =
    RENAMED_CITIES[timeZone] ?? timeZone.slice(timeZone.lastIndexOf("/") + 1).replaceAll("_", " ");
  return offset ? `${city} (${offset})` : city;
}

/** Everything about an instant but its zone: `Monday, Dec 28, 2026, 7:29 AM`. */
export function formatExactTime(value: TimeValue, intl: Pick<IntlShape, "formatDate">): string {
  return intl.formatDate(value, { weekday: "long", ...FULL_DAY, ...TIME });
}

function capitalize(text: string, locale: string) {
  const [first = "", ...rest] = text;
  return first.toLocaleUpperCase(locale) + rest.join("");
}

/** Minutes and hours to or from an instant less than a day away. Under a minute is "now". */
function countHours(ms: number, intl: Pick<IntlShape, "formatRelativeTime">) {
  // What is past has fully passed: 91 minutes are one hour ago.
  const count = (unitMs: number) => (ms < 0 ? Math.ceil(ms / unitMs) : Math.round(ms / unitMs));
  if (Math.abs(ms) < MINUTE_MS) return intl.formatRelativeTime(0, "second", { numeric: "auto" });
  // `|| 0` as a rounded count can be -0.
  return Math.abs(count(MINUTE_MS)) < 60
    ? intl.formatRelativeTime(count(MINUTE_MS) || 0, "minute", { numeric: "auto" })
    : intl.formatRelativeTime(count(HOUR_MS) || 0, "hour", { numeric: "auto" });
}

/**
 * How long ago or ahead an instant is today, then its day: `12 minutes ago`, `3 hours ago`,
 * `Yesterday, 9:20 AM`, `Dec 12`, `Nov 4, 2025`. Days are calendar days in the person's time zone.
 * `inSentence` keeps the first letter small, for a time after other words.
 */
export function formatRelativeTimestamp(
  value: TimeValue,
  intl: TimestampIntl,
  now = Date.now(),
  { inSentence = false }: { inSentence?: boolean } = {},
): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return String(value);
  const ms = at.getTime() - now;
  const days = calendarDaysBetween(new Date(now), at, displayTimeZone(intl));
  if (Math.abs(days) > 1) return formatDay(at, intl, now);
  const text =
    days === 0 || Math.abs(ms) < HOUR_MS
      ? countHours(ms, intl)
      : intl.formatMessage(messages.dayAndTime, {
          day: intl.formatRelativeTime(days, "day", { numeric: "auto" }),
          time: formatTimeOfDay(at, intl),
        });
  return inSentence ? text : capitalize(text, intl.locale);
}

/** How far an instant is, however far: `in 3 days`, `2 months ago`. For beside its date. */
export function formatDistance(value: TimeValue, intl: TimestampIntl, now = Date.now()): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return String(value);
  const ms = at.getTime() - now;
  if (Math.abs(ms) < 24 * HOUR_MS) return countHours(ms, intl);
  const days = calendarDaysBetween(new Date(now), at, displayTimeZone(intl));
  const format = (count: number, unit: Intl.RelativeTimeFormatUnit) =>
    intl.formatRelativeTime(Math.round(count), unit, { numeric: "auto" });
  if (Math.abs(days) < DAYS_IN_MONTH) return format(days, "day");
  if (Math.abs(days) < DAYS_IN_YEAR) return format(days / DAYS_IN_MONTH, "month");
  return format(days / DAYS_IN_YEAR, "year");
}

/**
 * A short age for narrow rows: `now`, `12m`, `8h`, `2d`, and the day after a week. It is for the
 * past: a time ahead reads as `now`.
 */
export function formatCompactRelativeTimestamp(
  value: TimeValue,
  intl: Pick<IntlShape, "formatDate" | "formatNumber" | "formatRelativeTime" | "timeZone">,
  now = Date.now(),
): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return String(value);
  const age = Math.max(0, now - at.getTime());
  const compact = (count: number, unit: "minute" | "hour" | "day") =>
    intl.formatNumber(count, { style: "unit", unit, unitDisplay: "narrow" });
  if (age < MINUTE_MS) return intl.formatRelativeTime(0, "second", { numeric: "auto" });
  if (age < HOUR_MS) return compact(Math.floor(age / MINUTE_MS), "minute");
  if (age < 24 * HOUR_MS) return compact(Math.floor(age / HOUR_MS), "hour");
  const days = calendarDaysBetween(at, new Date(now), displayTimeZone(intl));
  return days < DAYS_IN_WEEK ? compact(days, "day") : formatDay(at, intl, now);
}

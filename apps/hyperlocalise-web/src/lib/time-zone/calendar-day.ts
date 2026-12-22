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
/** The time zone the app shows times in: the person's preference, or else the browser's. */
export function displayTimeZone(intl: { timeZone?: string }): string {
  return intl.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export const DAY_MS = 86_400_000;

/** Formatters by time zone. Making one is slow, and a list asks for the day of every entry. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** How far `timeZone` is ahead of UTC at an instant. */
export function zoneOffsetMs(at: number, timeZone: string): number {
  const parts = zoneFormatter(timeZone).formatToParts(at);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return (
    Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute"),
      part("second"),
    ) - at
  );
}

/** The first instant of a calendar day in `timeZone`. `midnight` is that day's midnight in UTC. */
export function startOfDay(midnight: number, timeZone: string): number {
  // A clock change near this midnight leaves two offsets to choose from.
  const starts = [midnight - DAY_MS, midnight + DAY_MS].map(
    (at) => midnight - zoneOffsetMs(at, timeZone),
  );
  const exact = starts.filter((start) => start + zoneOffsetMs(start, timeZone) === midnight);
  // With no match the clocks skip midnight, and the day starts at the change: the later instant.
  return exact.length > 0 ? Math.min(...exact) : Math.max(...starts);
}

/** The calendar day of an instant, as `YYYY-MM-DD` in `timeZone`. */
export function calendarDay(at: string | Date, timeZone: string): string {
  const parts = zoneFormatter(timeZone).formatToParts(new Date(at));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Midnight in UTC of a `YYYY-MM-DD` day, which numbers the days without a time zone. */
function utcMidnight(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** Calendar days in `timeZone` from `from` to `to`; negative once `to` has passed. */
export function calendarDaysBetween(
  from: string | Date,
  to: string | Date,
  timeZone: string,
): number {
  return Math.round(
    (utcMidnight(calendarDay(to, timeZone)) - utcMidnight(calendarDay(from, timeZone))) / DAY_MS,
  );
}

/** The last second of a `YYYY-MM-DD` day in `timeZone`, for work due "by the end of that day". */
export function endOfCalendarDay(day: string, timeZone: string): string {
  return new Date(startOfDay(utcMidnight(day) + DAY_MS, timeZone) - 1000).toISOString();
}

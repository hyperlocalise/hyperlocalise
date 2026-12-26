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

/**
 * Times shown to people go through `intl`: it carries the language, time zone and clock they chose
 * in Preferences. `toLocaleString()` and `new Intl.DateTimeFormat(undefined)` follow the browser.
 */
export type TimestampIntl = Pick<IntlShape, "formatDate" | "formatRelativeTime">;

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 3_600;
const DAY_SECONDS = 86_400;
const MONTH_SECONDS = 30 * DAY_SECONDS;
const YEAR_SECONDS = 365 * DAY_SECONDS;

/** The date and time of an instant. Text that is not a date is returned as it is. */
export function formatTimestamp(value: string, intl: Pick<IntlShape, "formatDate">): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return intl.formatDate(date, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * How long ago or ahead an instant is. A month or more away it is a date, or still a distance with
 * `distant: "relative"`. Under a minute is "now": the text on screen isn't redrawn every second.
 */
export function formatRelativeTimestamp(
  value: string,
  intl: TimestampIntl,
  now = Date.now(),
  { distant = "date" }: { distant?: "date" | "relative" } = {},
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const seconds = Math.round((date.getTime() - now) / 1000);
  const distance = Math.abs(seconds);
  const format = (unitSeconds: number, unit: Intl.RelativeTimeFormatUnit) =>
    intl.formatRelativeTime(Math.round(seconds / unitSeconds), unit, { numeric: "auto" });
  if (distance < MINUTE_SECONDS) return intl.formatRelativeTime(0, "second", { numeric: "auto" });
  if (distance < HOUR_SECONDS) return format(MINUTE_SECONDS, "minute");
  if (distance < DAY_SECONDS) return format(HOUR_SECONDS, "hour");
  if (distance < MONTH_SECONDS) return format(DAY_SECONDS, "day");
  if (distant === "date") return intl.formatDate(date, { dateStyle: "medium" });
  return distance < YEAR_SECONDS ? format(MONTH_SECONDS, "month") : format(YEAR_SECONDS, "year");
}

/**
 * A short age for narrow columns: `now`, `1m`, `8h`, `3d`, `1w`, and a date after about eight weeks.
 * It is for the past: a time ahead reads as `now`.
 */
export function formatCompactRelativeTimestamp(
  value: string,
  intl: Pick<IntlShape, "formatDate" | "formatNumber" | "formatRelativeTime">,
  now = Date.now(),
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);
  const compact = (count: number, unit: "minute" | "hour" | "day" | "week") =>
    intl.formatNumber(count, { style: "unit", unit, unitDisplay: "narrow" });
  if (minutes < 1) return intl.formatRelativeTime(0, "second", { numeric: "auto" });
  if (minutes < 60) return compact(minutes, "minute");
  if (hours < 24) return compact(hours, "hour");
  if (days < 7) return compact(days, "day");
  if (weeks < 8) return compact(weeks, "week");
  return intl.formatDate(date, { dateStyle: "medium" });
}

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

/** The date and time of an instant. Text that is not a date is returned as it is. */
export function formatTimestamp(value: string, intl: Pick<IntlShape, "formatDate">): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return intl.formatDate(date, { dateStyle: "medium", timeStyle: "short" });
}

/** How long ago or ahead an instant is, and its date once that is a month or more. */
export function formatRelativeTimestamp(
  value: string,
  intl: TimestampIntl,
  now = Date.now(),
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const seconds = Math.round((date.getTime() - now) / 1000);
  const distance = Math.abs(seconds);
  const format = (unitSeconds: number, unit: Intl.RelativeTimeFormatUnit) =>
    intl.formatRelativeTime(Math.round(seconds / unitSeconds), unit, { numeric: "auto" });
  if (distance < MINUTE_SECONDS) return format(1, "second");
  if (distance < HOUR_SECONDS) return format(MINUTE_SECONDS, "minute");
  if (distance < DAY_SECONDS) return format(HOUR_SECONDS, "hour");
  if (distance < MONTH_SECONDS) return format(DAY_SECONDS, "day");
  return intl.formatDate(date);
}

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
import { DAY_MS, startOfDay } from "@/lib/time-zone/calendar-day";

/** Whole days in the time zone the page shows, as date inputs give them; "" leaves that side open. */
export type DateRange = { from: string; to: string };

export const EMPTY_DATE_RANGE: DateRange = { from: "", to: "" };

/** The instants a range covers. `to` is the start of the day after, which the API leaves out. */
export function dateRangeWindow(
  range: DateRange,
  timeZone: string,
): { from?: string; to?: string } {
  const startOf = (day: string, offset: number) => {
    const midnight = Date.parse(`${day}T00:00:00Z`);
    return Number.isNaN(midnight)
      ? undefined
      : new Date(startOfDay(midnight + offset * DAY_MS, timeZone)).toISOString();
  };
  return { from: startOf(range.from, 0), to: startOf(range.to, 1) };
}

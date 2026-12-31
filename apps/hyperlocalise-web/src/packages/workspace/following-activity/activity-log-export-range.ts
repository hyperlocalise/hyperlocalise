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
import { DAY_MS, startOfDay, zoneOffsetMs } from "@/lib/time-zone/calendar-day";

/** Whole days in the time zone the page shows, as date inputs give them. */
export type ExportDays = { from: string; to: string };

/**
 * The instants that the days cover, with the offset of the time zone: go-svc names the file after
 * those days. `to` is the start of the day after.
 */
export function exportRange({ from, to }: ExportDays, timeZone: string) {
  return {
    from: startOfDayWithOffset(from, 0, timeZone),
    to: startOfDayWithOffset(to, 1, timeZone),
  };
}

function startOfDayWithOffset(day: string, daysLater: number, timeZone: string) {
  const at = startOfDay(Date.parse(`${day}T00:00:00Z`) + daysLater * DAY_MS, timeZone);
  const offset = Math.round(zoneOffsetMs(at, timeZone) / 60_000);
  const local = new Date(at + offset * 60_000).toISOString().slice(0, 19);
  const digits = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.abs(offset);
  return `${local}${offset < 0 ? "-" : "+"}${digits(Math.floor(minutes / 60))}:${digits(minutes % 60)}`;
}

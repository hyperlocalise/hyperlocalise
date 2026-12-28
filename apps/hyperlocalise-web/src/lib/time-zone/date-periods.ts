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

/** Periods that end today, by how many days before today they start. */
export const datePeriods = { today: 0, last_7_days: 6, last_30_days: 29 } as const;
export type DatePeriod = keyof typeof datePeriods;

export function isDatePeriod(value: string | null | undefined): value is DatePeriod {
  return value != null && Object.hasOwn(datePeriods, value);
}

/** The first day of a period as `YYYY-MM-DD`, in the person's own time zone. A day stays as it is. */
export function firstDayOf(value: string, now?: Date): string;
export function firstDayOf(value: string | undefined, now?: Date): string | undefined;
export function firstDayOf(value: string | undefined, now = new Date()) {
  if (!isDatePeriod(value)) return value;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - datePeriods[value]);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

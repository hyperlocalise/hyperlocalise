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

/**
 * One of `locales`, so that several languages take turns, one a day in the reader's time zone.
 * Null when there are none.
 */
export function languageOfTheDay({
  locales,
  now,
  timeZone,
}: {
  locales: readonly string[];
  now: number;
  timeZone?: string;
}): string | null {
  const sorted = [...new Set(locales)].toSorted();
  if (sorted.length === 0) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const day = Date.UTC(read("year"), read("month") - 1, read("day")) / 86_400_000;
  return sorted[day % sorted.length]!;
}

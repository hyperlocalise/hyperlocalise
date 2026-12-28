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
 * Reads a length of time as people type it, in minutes: "1h 30m", "1:30", "1.5h" or "45m". A whole
 * number alone is minutes. Null when it is not a length of time.
 */
export function parseDuration(text: string): number | null {
  const typed = text.trim().toLowerCase().replace(",", ".");
  if (/^\d{1,6}$/.test(typed)) return Number(typed);

  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(typed);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  const units =
    /^(?:(\d{1,4}(?:\.\d{1,4})?)\s*h(?:ours?|rs?)?)?\s*(?:(\d{1,6})\s*(?:m(?:in(?:ute)?s?)?)?)?$/.exec(
      typed,
    );
  // Without hours, a number needs its unit, or "1.5" could be either.
  if (!units || (units[1] === undefined && units[2] === undefined)) return null;
  return Math.round(Number(units[1] ?? 0) * 60) + Number(units[2] ?? 0);
}

/** Writes minutes the short way that `parseDuration` reads, such as "1h 30m". */
export function writeDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

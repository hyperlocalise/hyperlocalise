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
import { mediaTime } from "@/lib/primitives/media/media-time";

/** Such as 0:12.3, which `parseVideoTime` reads back. */
export function formatVideoTime(ms: number) {
  return mediaTime(ms / 1000, { tenths: true });
}

/** Reads `ss`, `m:ss` or `h:mm:ss`, each with an optional fraction. Null when it is not a time. */
export function parseVideoTime(value: string): number | null {
  const match = /^(?:(?:(\d{1,2}):)?(\d{1,3}):)?(\d{1,5}(?:[.,]\d{1,3})?)$/.exec(value.trim());
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  const parsedSeconds = Number((seconds ?? "").replace(",", "."));
  if (minutes !== undefined && parsedSeconds >= 60) return null;
  return Math.round((Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + parsedSeconds) * 1000);
}

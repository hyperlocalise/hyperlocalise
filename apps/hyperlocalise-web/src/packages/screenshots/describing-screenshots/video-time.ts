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
/** `m:ss.t`, or `h:mm:ss.t` from an hour on. The tenth is left out when it is zero. */
export function formatVideoTime(ms: number) {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const seconds = Math.floor(tenths / 10);
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const head = hours > 0 ? `${hours}:${pad(minutes)}` : `${minutes}`;
  const tenth = tenths % 10;
  return `${head}:${pad(seconds % 60)}${tenth ? `.${tenth}` : ""}`;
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

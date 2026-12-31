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
 * A moment or a length in a sound or a video: 0:12, 12:05 or 1:02:05. Editors show tenths too, as
 * 0:12.3. It rounds down, but 1.4 seconds, which a computer keeps as 1.3999, is 1.4.
 */
export function mediaTime(seconds: number, options: { tenths?: boolean } = {}): string {
  const tenths = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds) * 10 + 1e-6) : 0;
  const whole = Math.floor(tenths / 10);
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const head = hours ? `${hours}:${pad(minutes)}` : String(minutes);
  return `${head}:${pad(whole % 60)}${options.tenths ? `.${tenths % 10}` : ""}`;
}

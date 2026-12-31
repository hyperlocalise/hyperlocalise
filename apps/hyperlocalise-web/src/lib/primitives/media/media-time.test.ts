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
import { describe, expect, it } from "vite-plus/test";

import { mediaTime } from "./media-time";

describe("mediaTime", () => {
  it.each([
    [12.34, "0:12", "0:12.3"],
    [1.4, "0:01", "0:01.4"],
    [59.99, "0:59", "0:59.9"],
    [65.5, "1:05", "1:05.5"],
    [3725, "1:02:05", "1:02:05.0"],
    [-2, "0:00", "0:00.0"],
    [Infinity, "0:00", "0:00.0"],
  ])("writes %d as %s, and as %s in an editor", (seconds, short, long) => {
    expect(mediaTime(seconds)).toBe(short);
    expect(mediaTime(seconds, { tenths: true })).toBe(long);
  });
});

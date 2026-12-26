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

import { parseDuration, writeDuration } from "./duration";

describe("parseDuration", () => {
  it.each([
    ["1h 30m", 90],
    ["1h30", 90],
    [" 1 H 30 M ", 90],
    ["2 hours 5 minutes", 125],
    ["1:05", 65],
    ["1.5h", 90],
    ["1,5h", 90],
    ["45m", 45],
    ["45", 45],
    ["0", 0],
    ["25h", 1500],
  ])("reads %s as %i minutes", (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes);
  });

  it.each(["", "  ", "soon", "1.5", "1:75", "-5m", "h", "30m 1h", "1h 30m 5s"])(
    "does not read %j",
    (text) => {
      expect(parseDuration(text)).toBeNull();
    },
  );

  it.each([0, 5, 60, 90, 1440])("reads back %i minutes as written", (minutes) => {
    expect(parseDuration(writeDuration(minutes))).toBe(minutes);
  });
});

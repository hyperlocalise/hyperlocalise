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

import { exportRange } from "./activity-log-export-range";

describe("exportRange", () => {
  it("covers whole days, with the offset of the time zone on each of them", () => {
    // Berlin is an hour ahead of UTC in winter, and two in summer.
    expect(exportRange({ from: "2026-01-01", to: "2026-07-31" }, "Europe/Berlin")).toEqual({
      from: "2026-01-01T00:00:00+01:00",
      to: "2026-08-01T00:00:00+02:00",
    });
  });

  it("writes offsets behind UTC and with minutes", () => {
    const day = { from: "2026-03-01", to: "2026-03-01" };
    expect(exportRange(day, "America/St_Johns")).toEqual({
      from: "2026-03-01T00:00:00-03:30",
      to: "2026-03-02T00:00:00-03:30",
    });
    expect(exportRange(day, "UTC").from).toBe("2026-03-01T00:00:00+00:00");
  });
});

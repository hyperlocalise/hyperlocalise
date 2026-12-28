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

import { dateRangeWindow } from "./date-range";

describe("dateRangeWindow", () => {
  const day = (date: string, timeZone: string) =>
    dateRangeWindow({ from: date, to: date }, timeZone);

  it.each([
    ["UTC", "2026-12-20", "2026-12-20T00:00:00.000Z", "2026-12-21T00:00:00.000Z"],
    ["America/Los_Angeles", "2026-12-20", "2026-12-20T08:00:00.000Z", "2026-12-21T08:00:00.000Z"],
    ["Pacific/Kiritimati", "2026-12-20", "2026-12-19T10:00:00.000Z", "2026-12-20T10:00:00.000Z"],
    // Days with 23 and 25 hours.
    ["America/New_York", "2026-03-08", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
    ["America/New_York", "2026-11-01", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"],
    // Clocks went from 00:00 to 01:00, so this day had no midnight.
    ["America/Sao_Paulo", "2018-11-04", "2018-11-04T03:00:00.000Z", "2018-11-05T02:00:00.000Z"],
  ])("covers the whole day in %s on %s", (timeZone, date, from, to) => {
    expect(day(date, timeZone)).toEqual({ from, to });
  });

  it("leaves an empty side open", () => {
    expect(dateRangeWindow({ from: "", to: "" }, "UTC")).toEqual({
      from: undefined,
      to: undefined,
    });
  });
});
